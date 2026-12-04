import type * as SQLite from "expo-sqlite";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { getOwnerProgressionBackup, OwnerProgressionBackupConflictError } from "@/services/supabase/ownerProgressionBackupRepository";
import { toPlayerTag, type PlayerTag } from "@/types/identity";
import {
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  assertOwnerProgressionBackupStateV1,
  type OwnerProgressionBackupStateV1,
} from "./ownerProgressionBackupContract";
import {
  applyProgressionSnapshotRestoreInTransaction,
  readLocalProgressionPresenceInDatabase,
  validateAndMapState,
} from "./progressionSnapshotRestoreService";

interface LocalAccountRow {
  readonly player_tag: string;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) =>
      JSON.stringify(key) + ":" + stableJson(record[key]),
    ).join(",") + "}";
  }
  return JSON.stringify(value) ?? "undefined";
}

export interface RestoreOwnerProgressionBackupInput {
  readonly client: ClashOneSupabaseClient;
  readonly expectedCloudRevision: number;
  readonly confirmedState: OwnerProgressionBackupStateV1;
}

export interface RestoreOwnerProgressionBackupResult {
  readonly restoredRevision: number;
  readonly restoredVillageCount: number;
  readonly removedLocalOnlyVillageCount: number;
  readonly restoredAt: string;
}

/**
 * Replaces the complete local linked-village set from one confirmed owner
 * backup. Every village is applied inside one SQLite exclusive transaction;
 * no village can be left half-restored if another village fails.
 */
export async function restoreOwnerProgressionBackup(
  input: RestoreOwnerProgressionBackupInput,
): Promise<RestoreOwnerProgressionBackupResult> {
  if (!Number.isSafeInteger(input.expectedCloudRevision) || input.expectedCloudRevision < 1) {
    throw new Error("INVALID_OWNER_BACKUP_REVISION");
  }
  assertOwnerProgressionBackupStateV1(input.confirmedState);
  const confirmedCandidate = stableJson(input.confirmedState);
  const mappedAccounts = input.confirmedState.accounts.map((account) => ({
    ...account,
    playerTag: toPlayerTag(account.playerTag),
    mapped: validateAndMapState(account.progression),
  }));

  const ownerContext = captureAuthenticatedOwnerContext();
  const { ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  assertAuthenticatedOwnerContext(ownerContext);

  const cloud = await getOwnerProgressionBackup(input.client);
  assertAuthenticatedOwnerContext(ownerContext);
  if (!cloud) {
    throw new OwnerProgressionBackupConflictError(input.expectedCloudRevision, null);
  }
  if (cloud.revision !== input.expectedCloudRevision) {
    throw new OwnerProgressionBackupConflictError(
      input.expectedCloudRevision,
      cloud.revision,
    );
  }
  if (cloud.state_schema_version !== OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION) {
    throw new Error("UNSUPPORTED_OWNER_BACKUP_SCHEMA");
  }
  assertOwnerProgressionBackupStateV1(cloud.state);
  if (stableJson(cloud.state) !== confirmedCandidate) {
    throw new Error("OWNER_BACKUP_CANDIDATE_CHANGED");
  }

  let removedLocalOnlyVillageCount = 0;
  await db.withExclusiveTransactionAsync(async (txn: SQLite.SQLiteDatabase) => {
    assertAuthenticatedOwnerContext(ownerContext);
    const localAccounts = await txn.getAllAsync<LocalAccountRow>(
      "SELECT player_tag FROM accounts WHERE owner_user_id = ?",
      [ownerUserId],
    );
    const cloudTags = new Set(mappedAccounts.map((account) => account.playerTag));

    // A whole-owner restore intentionally replaces the local linked-village
    // set. The caller must disclose this removal in its confirmation preview.
    for (const localAccount of localAccounts) {
      const localTag = toPlayerTag(localAccount.player_tag);
      if (!cloudTags.has(localTag)) {
        await txn.runAsync(
          "DELETE FROM accounts WHERE owner_user_id = ? AND player_tag = ?",
          [ownerUserId, localTag],
        );
        await txn.runAsync(
          "DELETE FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
          [ownerUserId, localTag],
        );
        removedLocalOnlyVillageCount += 1;
      }
    }

    for (const account of mappedAccounts) {
      assertAuthenticatedOwnerContext(ownerContext);
      const expectedPresence = await readLocalProgressionPresenceInDatabase(
        txn,
        ownerUserId,
        account.playerTag,
      );
      await txn.runAsync(
        `INSERT INTO accounts (
           owner_user_id, player_tag, account_name, display_color,
           townhall_level, builder_count, builder_base_builder_count, last_updated
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
           account_name = excluded.account_name,
           display_color = excluded.display_color,
           townhall_level = excluded.townhall_level,
           builder_count = excluded.builder_count,
           builder_base_builder_count = excluded.builder_base_builder_count,
           last_updated = excluded.last_updated`,
        [
          ownerUserId,
          account.playerTag,
          account.accountName,
          account.displayColor,
          account.townHallLevel,
          account.builderCount,
          account.builderBaseBuilderCount,
          Date.now(),
        ],
      );

      await applyProgressionSnapshotRestoreInTransaction({
        db: txn,
        ownerUserId,
        playerTag: account.playerTag,
        mapped: account.mapped,
        expectedPresence,
        cloudRevision: cloud.revision,
        assertOwnerContext: () => assertAuthenticatedOwnerContext(ownerContext),
      });
    }

    const restoredAtMs = Date.now();
    await txn.runAsync(
      `INSERT INTO owner_progression_backup_state (
         owner_user_id, cloud_revision, last_synced_at_ms,
         retry_count, retry_at_ms, error_code, conflict_revision, restore_deferred
       ) VALUES (?, ?, ?, 0, NULL, NULL, NULL, 0)
       ON CONFLICT(owner_user_id) DO UPDATE SET
         cloud_revision = excluded.cloud_revision,
         last_synced_at_ms = excluded.last_synced_at_ms,
         retry_count = 0, retry_at_ms = NULL,
         error_code = NULL, conflict_revision = NULL, restore_deferred = 0`,
      [ownerUserId, cloud.revision, restoredAtMs],
    );

    const foreignKeyViolations = await txn.getAllAsync<{
      table: string;
      parent: string;
      fkid: number;
    }>("PRAGMA foreign_key_check");
    if (foreignKeyViolations.length > 0) {
      const first = foreignKeyViolations[0];
      throw new Error(
        "OWNER_RESTORE_FOREIGN_KEY_VIOLATION:" +
        first.table + ":" + first.parent + ":" + first.fkid,
      );
    }
    assertAuthenticatedOwnerContext(ownerContext);
  });

  assertAuthenticatedOwnerContext(ownerContext);
  return {
    restoredRevision: cloud.revision,
    restoredVillageCount: mappedAccounts.length,
    removedLocalOnlyVillageCount,
    restoredAt: new Date().toISOString(),
  };
}
