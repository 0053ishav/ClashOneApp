import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { ProgressionSnapshotConflictError } from "@/services/supabase/progressionSnapshotRepository";
import type { PlayerTag } from "@/types/identity";
import { inspectCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotReadService";
import { syncLocalProgressionToCloud } from "@/services/sync/progressionSyncService";
import {
  listPendingProgressionSyncRecords,
  markProgressionGenerationSynced,
  recordProgressionSyncConflict,
  recordProgressionSyncFailure,
  type LocalProgressionSyncRecord,
} from "@/services/sync/progressionSyncStateService";

const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 6 * 60 * 60 * 1_000;
const DEBOUNCE_MS = 1_500;

let inFlightRun: Promise<AutomaticProgressionSyncSummary> | null = null;

export interface AutomaticProgressionSyncSummary {
  attempted: number;
  uploaded: number;
  conflicted: number;
  deferred: number;
  failed: number;
  nextRetryAtMs: number | null;
}

function isConflictPaused(record: LocalProgressionSyncRecord): boolean {
  return record.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT" ||
    record.errorCode === "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE";
}

function errorCode(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_:-]{1,80}$/.test(error.code)
  ) {
    return error.code;
  }
  return "SYNC_NETWORK_OR_SERVER_ERROR";
}

function retryAt(retryCount: number, now: number): number {
  const exponent = Math.min(Math.max(retryCount - 1, 0), 13);
  return now + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** exponent);
}

async function pauseForConflict(
  playerTag: PlayerTag,
  generation: number,
  currentCloudRevision: number | null,
): Promise<void> {
  await recordProgressionSyncConflict({
    playerTag,
    generation,
    currentCloudRevision,
  });
}

async function syncOneVillage(
  client: ClashOneSupabaseClient,
  record: LocalProgressionSyncRecord,
): Promise<"uploaded" | "conflicted" | "deferred" | "failed"> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const now = Date.now();

  if (record.restoreDeferred) return "deferred";
  if (isConflictPaused(record)) return "conflicted";
  if (record.retryAtMs !== null && record.retryAtMs > now) return "deferred";

  try {
    // This authenticated read is also the network-availability gate. Offline,
    // expired-token, and server failures are retried without changing revisions.
    const inspection = await inspectCloudProgressionSnapshot({
      client,
      playerTag: record.playerTag,
    });
    assertAuthenticatedOwnerContext(ownerContext);

    if (inspection.localPresence === "account_missing") {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        inspection.status === "available" || inspection.status === "unsupported_schema" || inspection.status === "invalid_snapshot"
          ? inspection.cloud.revision
          : null,
      );
      return "conflicted";
    }

    if (inspection.status === "unsupported_schema" || inspection.status === "invalid_snapshot") {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        inspection.cloud.revision,
      );
      return "conflicted";
    }

    if (inspection.status === "not_found") {
      if (record.cloudRevision !== null) {
        await pauseForConflict(record.playerTag, record.generation, null);
        return "conflicted";
      }

      if (inspection.localPresence === "empty") {
        // Nothing to back up. Consume this generation without creating an
        // empty cloud snapshot; the next real progression write becomes dirty.
        await markProgressionGenerationSynced({
          playerTag: record.playerTag,
          generation: record.generation,
          cloudRevision: null,
        });
        return "deferred";
      }

      const saved = await syncLocalProgressionToCloud({
        client,
        playerTag: record.playerTag,
        expectedRevision: null,
      });
      assertAuthenticatedOwnerContext(ownerContext);
      await markProgressionGenerationSynced({
        playerTag: record.playerTag,
        generation: record.generation,
        cloudRevision: saved.revision,
      });
      return "uploaded";
    }

    // A cloud snapshot with no locally recorded base revision is not consent
    // to overwrite it. New devices must restore explicitly first.
    if (record.cloudRevision === null) {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        inspection.cloud.revision,
      );
      return "conflicted";
    }

    // Never auto-upload an empty aggregate over an existing cloud snapshot.
    // This covers reset/clear operations without guessing whether the deletion
    // was intentional or a restore/import intermediate state.
    if (inspection.localPresence === "empty") {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        inspection.cloud.revision,
      );
      return "conflicted";
    }

    if (inspection.cloud.revision !== record.cloudRevision) {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        inspection.cloud.revision,
      );
      return "conflicted";
    }

    const saved = await syncLocalProgressionToCloud({
      client,
      playerTag: record.playerTag,
      expectedRevision: record.cloudRevision,
    });
    assertAuthenticatedOwnerContext(ownerContext);

    // Mark only the generation captured before export. If another local write
    // occurred during the upload, the newer generation remains pending.
    await markProgressionGenerationSynced({
      playerTag: record.playerTag,
      generation: record.generation,
      cloudRevision: saved.revision,
    });
    return "uploaded";
  } catch (error) {
    assertAuthenticatedOwnerContext(ownerContext);
    if (error instanceof ProgressionSnapshotConflictError) {
      await pauseForConflict(
        record.playerTag,
        record.generation,
        error.currentRevision,
      );
      return "conflicted";
    }

    const nextAttempt = record.retryCount + 1;
    await recordProgressionSyncFailure({
      playerTag: record.playerTag,
      generation: record.generation,
      errorCode: errorCode(error),
      retryAtMs: retryAt(nextAttempt, Date.now()),
    });
    return "failed";
  }
}

/**
 * Runs a single serialized pass over dirty villages for the active Clerk owner.
 * Every upload uses the existing create-only/CAS snapshot writer; this layer
 * never performs last-write-wins or an implicit restore.
 */
export function runAutomaticProgressionSync(
  client: ClashOneSupabaseClient,
): Promise<AutomaticProgressionSyncSummary> {
  if (inFlightRun) {
    // A SQLite change or lifecycle event may arrive during an upload. Queue one
    // fresh pass after the active one so a newer generation is not stranded.
    return inFlightRun.catch(() => undefined).then(() => runAutomaticProgressionSync(client));
  }

  const pending = (async (): Promise<AutomaticProgressionSyncSummary> => {
    const ownerContext = captureAuthenticatedOwnerContext();
    const records = await listPendingProgressionSyncRecords();
    assertAuthenticatedOwnerContext(ownerContext);

    const summary: AutomaticProgressionSyncSummary = {
      attempted: 0,
      uploaded: 0,
      conflicted: 0,
      deferred: 0,
      failed: 0,
      nextRetryAtMs: null,
    };

    for (const record of records) {
      assertAuthenticatedOwnerContext(ownerContext);
      const result = await syncOneVillage(client, record);
      summary.attempted += 1;
      if (result === "uploaded") summary.uploaded += 1;
      else if (result === "conflicted") summary.conflicted += 1;
      else if (result === "deferred") summary.deferred += 1;
      else summary.failed += 1;
    }

    const remaining = await listPendingProgressionSyncRecords();
    assertAuthenticatedOwnerContext(ownerContext);
    summary.nextRetryAtMs = remaining
      .filter((record) => !isConflictPaused(record) && record.retryAtMs !== null)
      .reduce<number | null>((earliest, record) =>
        earliest === null || record.retryAtMs! < earliest ? record.retryAtMs : earliest,
      null);

    return summary;
  })();

  const tracked = pending.finally(() => {
    if (inFlightRun === tracked) inFlightRun = null;
  });
  inFlightRun = tracked;
  return tracked;
}

export function getProgressionSyncDebounceMs(): number {
  return DEBOUNCE_MS;
}
