import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import type { LocalProgressionSyncRecord } from "./progressionSyncStateService";

export interface OwnerProgressionBackupSyncState {
  readonly cloudRevision: number | null;
  readonly lastSyncedAtMs: number | null;
  readonly retryCount: number;
  readonly retryAtMs: number | null;
  readonly errorCode: string | null;
  readonly conflictRevision: number | null;
  readonly restoreDeferred: boolean;
}

interface OwnerSyncRow {
  cloud_revision: number | null;
  last_synced_at_ms: number | null;
  retry_count: number;
  retry_at_ms: number | null;
  error_code: string | null;
  conflict_revision: number | null;
  restore_deferred: number;
}

function mapOwnerSyncRow(row: OwnerSyncRow): OwnerProgressionBackupSyncState {
  return {
    cloudRevision: row.cloud_revision == null ? null : Number(row.cloud_revision),
    lastSyncedAtMs: row.last_synced_at_ms == null ? null : Number(row.last_synced_at_ms),
    retryCount: Number(row.retry_count),
    retryAtMs: row.retry_at_ms == null ? null : Number(row.retry_at_ms),
    errorCode: row.error_code,
    conflictRevision: row.conflict_revision == null ? null : Number(row.conflict_revision),
    restoreDeferred: row.restore_deferred === 1,
  };
}

export async function getOwnerProgressionBackupSyncState(): Promise<OwnerProgressionBackupSyncState> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  await db.runAsync(
    "INSERT INTO owner_progression_backup_state (owner_user_id) VALUES (?) ON CONFLICT(owner_user_id) DO NOTHING",
    [ownerUserId],
  );
  const row = await db.getFirstAsync<OwnerSyncRow>(
    `SELECT cloud_revision, last_synced_at_ms, retry_count,
            retry_at_ms, error_code, conflict_revision, restore_deferred
     FROM owner_progression_backup_state WHERE owner_user_id = ?`,
    [ownerUserId],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  if (!row) throw new Error("OWNER_BACKUP_SYNC_STATE_MISSING");
  return mapOwnerSyncRow(row);
}

export async function markOwnerProgressionBackupSynced(input: {
  readonly revision: number;
  readonly records: readonly LocalProgressionSyncRecord[];
  readonly syncedAtMs?: number;
}): Promise<void> {
  if (!Number.isSafeInteger(input.revision) || input.revision < 1) {
    throw new Error("INVALID_OWNER_BACKUP_REVISION");
  }
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const syncedAtMs = input.syncedAtMs ?? Date.now();

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `UPDATE progression_sync_state SET cloud_revision = ?
       WHERE owner_user_id = ?`,
      [input.revision, ownerUserId],
    );

    for (const record of input.records) {
      await txn.runAsync(
        `UPDATE progression_sync_state
         SET synced_generation = ?,
             dirty_at_ms = CASE WHEN generation = ? THEN NULL ELSE dirty_at_ms END,
             last_synced_at_ms = ?,
             cloud_revision = ?,
             retry_count = 0,
             retry_at_ms = NULL,
             error_code = NULL,
             conflict_revision = NULL,
             restore_deferred = 0
         WHERE owner_user_id = ? AND player_tag = ?
           AND generation >= ? AND synced_generation < ?`,
        [
          record.generation,
          record.generation,
          syncedAtMs,
          input.revision,
          ownerUserId,
          record.playerTag,
          record.generation,
          record.generation,
        ],
      );
    }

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
      [ownerUserId, input.revision, syncedAtMs],
    );
    assertAuthenticatedOwnerContext(ownerContext);
  });
  assertAuthenticatedOwnerContext(ownerContext);
}

export async function markOwnerProgressionBackupRestored(revision: number): Promise<void> {
  await markOwnerProgressionBackupSynced({ revision, records: [] });
}

export async function recordOwnerProgressionBackupConflict(
  currentCloudRevision: number | null,
  errorCode = "OWNER_PROGRESSION_BACKUP_CONFLICT",
): Promise<void> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  await db.runAsync(
    `INSERT INTO owner_progression_backup_state (
       owner_user_id, error_code, conflict_revision, retry_count, restore_deferred
     ) VALUES (?, ?, ?, 0, 0)
     ON CONFLICT(owner_user_id) DO UPDATE SET
       error_code = excluded.error_code,
       conflict_revision = excluded.conflict_revision,
       retry_at_ms = NULL`,
    [ownerUserId, errorCode, currentCloudRevision],
  );
  assertAuthenticatedOwnerContext(ownerContext);
}

export async function recordOwnerProgressionBackupFailure(input: {
  readonly errorCode: string;
  readonly retryAtMs: number;
}): Promise<void> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  await db.runAsync(
    `INSERT INTO owner_progression_backup_state (
       owner_user_id, error_code, retry_at_ms, retry_count, restore_deferred
     ) VALUES (?, ?, ?, 1, 0)
     ON CONFLICT(owner_user_id) DO UPDATE SET
       error_code = excluded.error_code,
       retry_at_ms = excluded.retry_at_ms,
       retry_count = owner_progression_backup_state.retry_count + 1`,
    [ownerUserId, input.errorCode, input.retryAtMs],
  );
  assertAuthenticatedOwnerContext(ownerContext);
}

export async function deferOwnerProgressionBackupRestore(
  expectedCloudRevision: number,
): Promise<void> {
  if (!Number.isSafeInteger(expectedCloudRevision) || expectedCloudRevision < 1) {
    throw new Error("INVALID_OWNER_BACKUP_REVISION");
  }
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  await db.runAsync(
    `INSERT INTO owner_progression_backup_state (
       owner_user_id, conflict_revision, restore_deferred, retry_count
     ) VALUES (?, ?, 1, 0)
     ON CONFLICT(owner_user_id) DO UPDATE SET
       conflict_revision = excluded.conflict_revision,
       restore_deferred = 1,
       error_code = NULL,
       retry_count = 0,
       retry_at_ms = NULL`,
    [ownerUserId, expectedCloudRevision],
  );
  assertAuthenticatedOwnerContext(ownerContext);
}

/** Explicitly select this device as the source for the entire owner backup. */
export async function resolveOwnerProgressionBackupUsingLocal(
  expectedCloudRevision: number | null,
): Promise<void> {
  if (
    expectedCloudRevision !== null &&
    (!Number.isSafeInteger(expectedCloudRevision) || expectedCloudRevision < 1)
  ) {
    throw new Error("INVALID_OWNER_BACKUP_REVISION");
  }
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const now = Date.now();

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      `UPDATE progression_sync_state
       SET generation = CASE
             WHEN generation > synced_generation THEN generation + 1
             ELSE synced_generation + 1
           END,
           dirty_at_ms = ?,
           retry_count = 0,
           retry_at_ms = NULL,
           error_code = NULL,
           conflict_revision = NULL,
           restore_deferred = 0
       WHERE owner_user_id = ?`,
      [now, ownerUserId],
    );
    await txn.runAsync(
      `INSERT INTO progression_sync_state (
         owner_user_id, player_tag, generation, synced_generation,
         dirty_at_ms, retry_count
       )
       SELECT owner_user_id, player_tag, 1, 0, ?, 0
       FROM accounts WHERE owner_user_id = ?
       ON CONFLICT(owner_user_id, player_tag) DO NOTHING`,
      [now, ownerUserId],
    );
    await txn.runAsync(
      `INSERT INTO owner_progression_backup_state (
         owner_user_id, cloud_revision, retry_count, retry_at_ms,
         error_code, conflict_revision, restore_deferred
       ) VALUES (?, ?, 0, NULL, NULL, NULL, 0)
       ON CONFLICT(owner_user_id) DO UPDATE SET
         cloud_revision = excluded.cloud_revision,
         retry_count = 0, retry_at_ms = NULL,
         error_code = NULL, conflict_revision = NULL, restore_deferred = 0`,
      [ownerUserId, expectedCloudRevision],
    );
    assertAuthenticatedOwnerContext(ownerContext);
  });
  assertAuthenticatedOwnerContext(ownerContext);
}
