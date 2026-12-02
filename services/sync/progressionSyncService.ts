import { assertAuthenticatedOwnerContext, captureAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  createPlayerAccount,
  listPlayerAccounts,
} from "@/services/supabase/playerAccountRepository";
import {
  saveProgressionSnapshot,
} from "@/services/supabase/progressionSnapshotRepository";
import { exportLocalProgressionSnapshot } from "@/services/sync/progressionSnapshotExporter";
import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import type { Json } from "@/types/supabase";

interface LocalAccountMetadata {
  player_tag: string;
  account_name: string;
  display_color: string;
}

export interface SyncLocalProgressionToCloudInput {
  readonly client: ClashOneSupabaseClient;
  readonly playerTag: PlayerTag;
  /**
   * Explicit concurrency decision made by the caller:
   * null is create-only; a number authorizes CAS against that exact revision.
   * This service never fetches a revision and silently treats it as consent.
   */
  readonly expectedRevision: number | null;
}

export interface SyncLocalProgressionToCloudResult {
  readonly revision: number;
  readonly stateSchemaVersion: number;
  readonly updatedAt: string;
}

/**
 * Performs one explicit local-to-cloud upload for a single account.
 *
 * This is intentionally not a background sync engine: it does not restore
 * cloud state, resolve conflicts, retry, enqueue work, or change local rows.
 */
export async function syncLocalProgressionToCloud(
  input: SyncLocalProgressionToCloudInput,
): Promise<SyncLocalProgressionToCloudResult> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const { ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  assertAuthenticatedOwnerContext(ownerContext);

  const localAccount = await db.getFirstAsync<LocalAccountMetadata>(
    `
      SELECT player_tag, account_name, display_color
      FROM accounts
      WHERE owner_user_id = ? AND player_tag = ?
      LIMIT 1
    `,
    [ownerUserId, input.playerTag],
  );

  assertAuthenticatedOwnerContext(ownerContext);
  if (!localAccount) {
    throw new Error("SYNC_ACCOUNT_NOT_FOUND");
  }

  // Ensure the cloud FK parent exists before creating the snapshot.
  const cloudAccounts = await listPlayerAccounts(input.client);
  assertAuthenticatedOwnerContext(ownerContext);

  if (!cloudAccounts.some((account) => account.player_tag === input.playerTag)) {
    try {
      await createPlayerAccount(input.client, {
        playerTag: input.playerTag,
        accountName: localAccount.account_name,
        displayColor: localAccount.display_color,
      });
    } catch (error) {
      // Another device may have created the same owner/tag pair concurrently.
      // Only treat a unique-key race as recoverable; all other failures escape.
      if (
        !error ||
        typeof error !== "object" ||
        !("code" in error) ||
        error.code !== "23505"
      ) {
        throw error;
      }

      const refreshedAccounts = await listPlayerAccounts(input.client);
      assertAuthenticatedOwnerContext(ownerContext);
      if (!refreshedAccounts.some((account) => account.player_tag === input.playerTag)) {
        throw error;
      }
    }
  }

  const snapshot = await exportLocalProgressionSnapshot(input.playerTag);
  assertAuthenticatedOwnerContext(ownerContext);

  // The exporter validates JSON safety before this conversion. JSON roundtrip
  // gives Supabase's mutable Json type a detached, serialization-safe value.
  const state = JSON.parse(JSON.stringify(snapshot.state)) as Json;

  const saved = await saveProgressionSnapshot(input.client, {
    playerTag: input.playerTag,
    state,
    stateSchemaVersion: snapshot.stateSchemaVersion,
    expectedRevision: input.expectedRevision,
    clientUpdatedAt: snapshot.clientUpdatedAt,
  });

  assertAuthenticatedOwnerContext(ownerContext);

  return {
    revision: saved.revision,
    stateSchemaVersion: saved.state_schema_version,
    updatedAt: saved.updated_at,
  };
}
