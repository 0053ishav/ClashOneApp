import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  assertAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import type { PlayerTag } from "@/types/identity";

export interface LocalProgressionSyncRecord {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly syncedGeneration: number;
  readonly dirtyAtMs: number | null;
  readonly lastSyncedAtMs: number | null;
  readonly cloudRevision: number | null;
  readonly retryCount: number;
  readonly retryAtMs: number | null;
  readonly errorCode: string | null;
  readonly conflictRevision: number | null;
  readonly restoreDeferred: boolean;
}

interface ProgressionSyncRow {
  player_tag: string;
  generation: number;
  synced_generation: number;
  dirty_at_ms: number | null;
  last_synced_at_ms: number | null;
  cloud_revision: number | null;
  retry_count: number;
  retry_at_ms: number | null;
  error_code: string | null;
  conflict_revision: number | null;
  restore_deferred?: number | null;
}

function mapRow(row: ProgressionSyncRow): LocalProgressionSyncRecord {
  return {
    playerTag: row.player_tag as PlayerTag,
    generation: Number(row.generation),
    syncedGeneration: Number(row.synced_generation),
    dirtyAtMs: row.dirty_at_ms == null ? null : Number(row.dirty_at_ms),
    lastSyncedAtMs: row.last_synced_at_ms == null ? null : Number(row.last_synced_at_ms),
    cloudRevision: row.cloud_revision == null ? null : Number(row.cloud_revision),
    retryCount: Number(row.retry_count),
    retryAtMs: row.retry_at_ms == null ? null : Number(row.retry_at_ms),
    errorCode: row.error_code,
    conflictRevision: row.conflict_revision == null ? null : Number(row.conflict_revision),
    restoreDeferred: row.restore_deferred === 1,
  };
}

const SELECT_COLUMNS = `
  player_tag, generation, synced_generation, dirty_at_ms,
  last_synced_at_ms, cloud_revision, retry_count, retry_at_ms,
  error_code, conflict_revision, restore_deferred
`;

/** Read durable dirty state for the current Clerk owner and one village. */
export async function getLocalProgressionSyncRecord(
  playerTag: PlayerTag,
): Promise<LocalProgressionSyncRecord | null> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const row = await db.getFirstAsync<ProgressionSyncRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM progression_sync_state
     WHERE owner_user_id = ? AND player_tag = ?`,
    [ownerUserId, playerTag],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return row ? mapRow(row) : null;
}

/** List pending villages for the current owner, oldest dirty aggregate first. */
export async function listPendingProgressionSyncRecords(): Promise<LocalProgressionSyncRecord[]> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const rows = await db.getAllAsync<ProgressionSyncRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM progression_sync_state
     WHERE owner_user_id = ? AND generation > synced_generation
       AND restore_deferred = 0
     ORDER BY dirty_at_ms ASC, player_tag ASC`,
    [ownerUserId],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return rows.map(mapRow);
}

/** List sync records for every village owned by the authenticated user. */
export async function listProgressionSyncRecords(): Promise<LocalProgressionSyncRecord[]> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const rows = await db.getAllAsync<ProgressionSyncRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM progression_sync_state
     WHERE owner_user_id = ?
     ORDER BY player_tag ASC`,
    [ownerUserId],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return rows.map(mapRow);
}

/**
 * Mark a generation clean only if no newer local mutation has happened since
 * the snapshot was captured. A zero-row update means the aggregate stays dirty.
 */
export async function markProgressionGenerationSynced(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly cloudRevision: number | null;
  readonly syncedAtMs?: number;
}): Promise<boolean> {
  if (!Number.isSafeInteger(input.generation) || input.generation < 0) {
    throw new Error("INVALID_SYNC_GENERATION");
  }
  if (
    input.cloudRevision !== null &&
    (!Number.isSafeInteger(input.cloudRevision) || input.cloudRevision < 1)
  ) {
    throw new Error("INVALID_CLOUD_REVISION");
  }

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const result = await db.runAsync(
    `UPDATE progression_sync_state
     SET synced_generation = ?,
         dirty_at_ms = CASE WHEN generation = ? THEN NULL ELSE dirty_at_ms END,
         last_synced_at_ms = CASE WHEN ? IS NULL THEN last_synced_at_ms ELSE ? END,
         cloud_revision = ?,
         retry_count = 0,
         retry_at_ms = NULL,
         error_code = NULL,
         conflict_revision = NULL,
         restore_deferred = 0
     WHERE owner_user_id = ? AND player_tag = ?
       AND generation >= ? AND synced_generation < ?`,
    [input.generation, input.generation, input.cloudRevision, input.syncedAtMs ?? Date.now(), input.cloudRevision, ownerUserId, input.playerTag, input.generation, input.generation],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return result.changes === 1;
}

/**
 * Explicitly accept the current cloud revision as the baseline for keeping
 * this device's progression. The generation remains dirty and must still pass
 * the coordinator's cloud inspection and CAS write before it is acknowledged.
 */
export async function resolveProgressionSyncConflictUsingLocal(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly expectedCloudRevision: number | null;
}): Promise<boolean> {
  if (!Number.isSafeInteger(input.generation) || input.generation < 0) {
    throw new Error("INVALID_SYNC_GENERATION");
  }
  if (
    input.expectedCloudRevision !== null &&
    (!Number.isSafeInteger(input.expectedCloudRevision) || input.expectedCloudRevision < 1)
  ) {
    throw new Error("INVALID_CLOUD_REVISION");
  }

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const result = await db.runAsync(
    `UPDATE progression_sync_state
     SET generation = CASE
           WHEN generation = synced_generation THEN generation + 1
           ELSE generation
         END,
         dirty_at_ms = CASE
           WHEN generation = synced_generation
             THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
           ELSE dirty_at_ms
         END,
         cloud_revision = ?,
         retry_count = 0,
         retry_at_ms = NULL,
         error_code = NULL,
         conflict_revision = NULL,
         restore_deferred = 0
     WHERE owner_user_id = ? AND player_tag = ?
       AND generation = ?
       AND (generation > synced_generation OR restore_deferred = 1)
       AND (error_code = 'PROGRESSION_SNAPSHOT_CONFLICT' OR restore_deferred = 1)
       AND conflict_revision IS ?`,
    [
      input.expectedCloudRevision,
      ownerUserId,
      input.playerTag,
      input.generation,
      input.expectedCloudRevision,
    ],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return result.changes === 1;
}

/**
 * Record that this device intentionally declined a cloud restore. This pauses
 * automatic uploads without presenting the choice as a synchronization error.
 */
export async function deferProgressionRestore(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number | null;
  readonly expectedCloudRevision: number;
}): Promise<boolean> {
  if (
    input.generation !== null &&
    (!Number.isSafeInteger(input.generation) || input.generation < 0)
  ) {
    throw new Error("INVALID_SYNC_GENERATION");
  }
  if (!Number.isSafeInteger(input.expectedCloudRevision) || input.expectedCloudRevision < 1) {
    throw new Error("INVALID_CLOUD_REVISION");
  }

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  let changes = 0;

  if (input.generation === null) {
    // An empty imported account may not have produced a dirty-sync row yet.
    // Persist the explicit choice anyway so a future progression write stays paused.
    const result = await db.runAsync(
      `INSERT INTO progression_sync_state (
         owner_user_id, player_tag, generation, synced_generation,
         dirty_at_ms, retry_count, retry_at_ms, error_code,
         conflict_revision, restore_deferred
       )
       VALUES (?, ?, 0, 0, NULL, 0, NULL, NULL, ?, 1)
       ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
         restore_deferred = 1,
         conflict_revision = excluded.conflict_revision,
         error_code = NULL,
         retry_count = 0,
         retry_at_ms = NULL`,
      [ownerUserId, input.playerTag, input.expectedCloudRevision],
    );
    changes = result.changes;
  } else {
    const result = await db.runAsync(
      `UPDATE progression_sync_state
       SET restore_deferred = 1,
           conflict_revision = ?,
           error_code = NULL,
           retry_at_ms = NULL,
           retry_count = 0
       WHERE owner_user_id = ? AND player_tag = ?
         AND generation = ?`,
      [input.expectedCloudRevision, ownerUserId, input.playerTag, input.generation],
    );
    changes = result.changes;
  }
  assertAuthenticatedOwnerContext(ownerContext);
  return changes === 1;
}

/**
 * Refresh the observed cloud revision after an explicit read detects drift.
 * This records what the user must review next; it never authorizes an upload.
 */
export async function refreshProgressionSyncConflictRevision(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly expectedPreviousCloudRevision: number | null;
  readonly currentCloudRevision: number;
}): Promise<boolean> {
  if (!Number.isSafeInteger(input.generation) || input.generation < 0) {
    throw new Error("INVALID_SYNC_GENERATION");
  }
  if (!Number.isSafeInteger(input.currentCloudRevision) || input.currentCloudRevision < 1) {
    throw new Error("INVALID_CLOUD_REVISION");
  }

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const result = await db.runAsync(
    `UPDATE progression_sync_state
     SET conflict_revision = ?
     WHERE owner_user_id = ? AND player_tag = ?
       AND generation = ?
       AND (generation > synced_generation OR restore_deferred = 1)
       AND (error_code = 'PROGRESSION_SNAPSHOT_CONFLICT' OR restore_deferred = 1)
       AND conflict_revision IS ?`,
    [
      input.currentCloudRevision,
      ownerUserId,
      input.playerTag,
      input.generation,
      input.expectedPreviousCloudRevision,
    ],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return result.changes === 1;
}

/** Persist retry metadata only for the generation that actually failed. */
export async function recordProgressionSyncFailure(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly errorCode: string;
  readonly retryAtMs: number | null;
}): Promise<boolean> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const result = await db.runAsync(
    `UPDATE progression_sync_state
     SET retry_count = retry_count + 1,
         retry_at_ms = ?,
         error_code = ?,
         conflict_revision = NULL
     WHERE owner_user_id = ? AND player_tag = ? AND generation = ?
       AND generation > synced_generation`,
    [input.retryAtMs, input.errorCode, ownerUserId, input.playerTag, input.generation],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return result.changes === 1;
}

/** Conflicts pause automatic uploads until an explicit user decision. */
export async function recordProgressionSyncConflict(input: {
  readonly playerTag: PlayerTag;
  readonly generation: number;
  readonly currentCloudRevision: number | null;
}): Promise<boolean> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const result = await db.runAsync(
    `UPDATE progression_sync_state
     SET retry_at_ms = NULL,
         error_code = 'PROGRESSION_SNAPSHOT_CONFLICT',
         conflict_revision = ?
     WHERE owner_user_id = ? AND player_tag = ? AND generation = ?
       AND generation > synced_generation`,
    [input.currentCloudRevision, ownerUserId, input.playerTag, input.generation],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return result.changes === 1;
}
