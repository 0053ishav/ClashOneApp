import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  getOwnerProgressionBackup,
  OwnerProgressionBackupConflictError,
  saveOwnerProgressionBackup,
} from "@/services/supabase/ownerProgressionBackupRepository";
import {
  listPendingProgressionSyncRecords,
  type LocalProgressionSyncRecord,
} from "@/services/sync/progressionSyncStateService";
import { exportLocalOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupExporter";
import { migrateLegacyCloudSnapshotsToOwnerBackup } from "@/services/sync/ownerProgressionBackupLegacyMigration";
import {
  getOwnerProgressionBackupSyncState,
  markOwnerProgressionBackupSynced,
  recordOwnerProgressionBackupConflict,
  recordOwnerProgressionBackupFailure,
} from "@/services/sync/ownerProgressionBackupSyncStateService";
import {
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  assertOwnerProgressionBackupStateV1,
} from "@/services/sync/ownerProgressionBackupContract";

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

function isConflictCode(code: string | null): boolean {
  return code !== null && (
    code === "OWNER_PROGRESSION_BACKUP_CONFLICT" ||
    code === "OWNER_BACKUP_RESTORE_REQUIRED" ||
    code === "OWNER_BACKUP_LEGACY_MIGRATION_REQUIRED" ||
    code === "OWNER_BACKUP_UNSUPPORTED_SCHEMA" ||
    code === "OWNER_BACKUP_INVALID_STATE" ||
    code.startsWith("LEGACY_PROGRESS_BACKUP_SCHEMA_UNSUPPORTED")
  );
}

function errorCode(error: unknown): string {
  if (
    error && typeof error === "object" &&
    "code" in error && typeof error.code === "string" &&
    /^[A-Z0-9_:-]{1,100}$/.test(error.code)
  ) return error.code;
  return "SYNC_NETWORK_OR_SERVER_ERROR";
}

function retryAt(retryCount: number, now: number): number {
  const exponent = Math.min(Math.max(retryCount - 1, 0), 13);
  return now + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** exponent);
}

function emptySummary(): AutomaticProgressionSyncSummary {
  return {
    attempted: 0,
    uploaded: 0,
    conflicted: 0,
    deferred: 0,
    failed: 0,
    nextRetryAtMs: null,
  };
}

async function syncOwnerBackup(
  client: ClashOneSupabaseClient,
  records: readonly LocalProgressionSyncRecord[],
): Promise<AutomaticProgressionSyncSummary> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const summary = emptySummary();
  const syncState = await getOwnerProgressionBackupSyncState();
  assertAuthenticatedOwnerContext(ownerContext);

  try {
    let cloud = await getOwnerProgressionBackup(client);
    assertAuthenticatedOwnerContext(ownerContext);

    if (!cloud && syncState.cloudRevision === null) {
      // Preserve existing cloud-only village backups when upgrading from the
      // legacy per-village model. This copies cloud data only; it never merges
      // local device state into the legacy migration.
      try {
        const migrated = await migrateLegacyCloudSnapshotsToOwnerBackup(client);
        assertAuthenticatedOwnerContext(ownerContext);
        if (migrated) {
          await recordOwnerProgressionBackupConflict(
            migrated.revision,
            "OWNER_BACKUP_RESTORE_REQUIRED",
          );
          summary.conflicted = 1;
          return summary;
        }
      } catch (migrationError) {
        const migrationErrorMessage =
          migrationError instanceof Error ? migrationError.message : "";

        if (
          migrationErrorMessage.startsWith("LEGACY_PROGRESS_BACKUP_SCHEMA_UNSUPPORTED") ||
          migrationErrorMessage.startsWith("LEGACY_PROGRESS_BACKUP_INVALID")
        ) {
          await recordOwnerProgressionBackupConflict(
            null,
            "OWNER_BACKUP_LEGACY_MIGRATION_REQUIRED",
          );
          summary.conflicted = 1;
          return summary;
        }
        throw migrationError;
      }
    }

    cloud = await getOwnerProgressionBackup(client);
    assertAuthenticatedOwnerContext(ownerContext);

    if (syncState.restoreDeferred) {
      summary.deferred = 1;
      return summary;
    }
    if (isConflictCode(syncState.errorCode)) {
      summary.conflicted = 1;
      return summary;
    }
    if (syncState.retryAtMs !== null && syncState.retryAtMs > Date.now()) {
      summary.deferred = 1;
      summary.nextRetryAtMs = syncState.retryAtMs;
      return summary;
    }

    if (!cloud && syncState.cloudRevision !== null) {
      await recordOwnerProgressionBackupConflict(
        null,
        "OWNER_PROGRESSION_BACKUP_CONFLICT",
      );
      summary.conflicted = 1;
      return summary;
    }

    if (cloud && syncState.cloudRevision === null) {
      await recordOwnerProgressionBackupConflict(
        cloud.revision,
        "OWNER_BACKUP_RESTORE_REQUIRED",
      );
      summary.conflicted = 1;
      return summary;
    }

    if (cloud && cloud.state_schema_version !== OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION) {
      await recordOwnerProgressionBackupConflict(
        cloud.revision,
        "OWNER_BACKUP_UNSUPPORTED_SCHEMA",
      );
      summary.conflicted = 1;
      return summary;
    }

    if (cloud && cloud.revision !== syncState.cloudRevision) {
      await recordOwnerProgressionBackupConflict(
        cloud.revision,
        "OWNER_PROGRESSION_BACKUP_CONFLICT",
      );
      summary.conflicted = 1;
      return summary;
    }

    if (cloud) {
      try {
        assertOwnerProgressionBackupStateV1(cloud.state);
      } catch {
        await recordOwnerProgressionBackupConflict(
          cloud.revision,
          "OWNER_BACKUP_INVALID_STATE",
        );
        summary.conflicted = 1;
        return summary;
      }
    }

    if (records.length === 0) return summary;
    summary.attempted = 1;

    const exported = await exportLocalOwnerProgressionBackup();
    assertAuthenticatedOwnerContext(ownerContext);
    const saved = await saveOwnerProgressionBackup(client, {
      state: exported.state,
      stateSchemaVersion: exported.stateSchemaVersion,
      expectedRevision: cloud?.revision ?? null,
      clientUpdatedAt: exported.clientUpdatedAt,
    });
    assertAuthenticatedOwnerContext(ownerContext);

    await markOwnerProgressionBackupSynced({
      revision: saved.revision,
      records,
    });
    assertAuthenticatedOwnerContext(ownerContext);
    summary.uploaded = 1;
    return summary;
  } catch (error) {
    assertAuthenticatedOwnerContext(ownerContext);
    if (error instanceof OwnerProgressionBackupConflictError) {
      await recordOwnerProgressionBackupConflict(
        error.currentRevision,
        "OWNER_PROGRESSION_BACKUP_CONFLICT",
      );
      summary.conflicted = 1;
      return summary;
    }

    const retryCount = syncState.retryCount + 1;
    const nextRetryAtMs = retryAt(retryCount, Date.now());
    await recordOwnerProgressionBackupFailure({
      errorCode: errorCode(error),
      retryAtMs: nextRetryAtMs,
    });
    summary.failed = 1;
    summary.nextRetryAtMs = nextRetryAtMs;
    return summary;
  }
}

/**
 * One owner backup is the cloud consistency boundary. Any village mutation
 * captures every linked village and advances one owner-wide revision; no
 * per-village cloud snapshot is written by this coordinator.
 */
export function runAutomaticProgressionSync(
  client: ClashOneSupabaseClient,
): Promise<AutomaticProgressionSyncSummary> {
  if (inFlightRun) {
    return inFlightRun.catch(() => undefined).then(() => runAutomaticProgressionSync(client));
  }

  const pending = (async (): Promise<AutomaticProgressionSyncSummary> => {
    const ownerContext = captureAuthenticatedOwnerContext();
    const records = await listPendingProgressionSyncRecords();
    assertAuthenticatedOwnerContext(ownerContext);
    return syncOwnerBackup(client, records);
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
