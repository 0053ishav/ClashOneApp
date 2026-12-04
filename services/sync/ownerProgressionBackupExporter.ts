import type * as SQLite from "expo-sqlite";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { toPlayerTag } from "@/types/identity";
import {
  OWNER_PROGRESSION_BACKUP_FORMAT,
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  type OwnerProgressionBackupAccountV1,
  type OwnerProgressionBackupStateV1,
} from "./ownerProgressionBackupContract";
import { exportProgressionSnapshotFromOwnerDatabase } from "./progressionSnapshotExporter";
import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

interface OwnerAccountRow {
  readonly player_tag: string;
  readonly account_name: string;
  readonly display_color: string;
  readonly townhall_level: number | null;
  readonly builder_count: number;
  readonly builder_base_builder_count: number;
}

export interface ExportedOwnerProgressionBackup {
  readonly state: OwnerProgressionBackupStateV1;
  readonly stateSchemaVersion: typeof OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION;
  readonly clientUpdatedAt: string;
}

/**
 * Captures the complete linked-village set from one SQLite read transaction.
 * Each village is mapped by the canonical per-village exporter, so field
 * semantics and validation stay identical across both backup boundaries.
 */
export async function exportLocalOwnerProgressionBackup(): Promise<ExportedOwnerProgressionBackup> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const villages: OwnerProgressionBackupAccountV1[] = [];

  await db.withExclusiveTransactionAsync(async (txn: SQLite.SQLiteDatabase) => {
    const accounts = await txn.getAllAsync<OwnerAccountRow>(
      `SELECT player_tag, account_name, display_color, townhall_level,
              builder_count, builder_base_builder_count
       FROM accounts
       WHERE owner_user_id = ?
       ORDER BY player_tag ASC`,
      [ownerUserId],
    );

    for (const account of accounts) {
      assertAuthenticatedOwnerContext(ownerContext);
      const playerTag = toPlayerTag(account.player_tag);
      const progression = await exportProgressionSnapshotFromOwnerDatabase(
        txn,
        ownerUserId,
        playerTag,
      );
      assertProgressionSnapshotStateV1(progression);
      villages.push({
        playerTag,
        accountName: account.account_name,
        displayColor: account.display_color,
        townHallLevel: Number.isSafeInteger(account.townhall_level)
          ? account.townhall_level
          : null,
        builderCount: Number.isSafeInteger(account.builder_count)
          ? account.builder_count
          : 1,
        builderBaseBuilderCount: Number.isSafeInteger(account.builder_base_builder_count)
          ? account.builder_base_builder_count
          : 1,
        progression,
      });
    }

    assertAuthenticatedOwnerContext(ownerContext);
  });

  assertAuthenticatedOwnerContext(ownerContext);
  return {
    state: {
      format: OWNER_PROGRESSION_BACKUP_FORMAT,
      accounts: villages,
    },
    stateSchemaVersion: OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
    clientUpdatedAt: new Date().toISOString(),
  };
}
