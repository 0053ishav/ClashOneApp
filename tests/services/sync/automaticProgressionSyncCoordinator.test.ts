import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import {
  getOwnerProgressionBackup,
  saveOwnerProgressionBackup,
  OwnerProgressionBackupConflictError,
} from "@/services/supabase/ownerProgressionBackupRepository";
import { listPendingProgressionSyncRecords } from "@/services/sync/progressionSyncStateService";
import { exportLocalOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupExporter";
import { migrateLegacyCloudSnapshotsToOwnerBackup } from "@/services/sync/ownerProgressionBackupLegacyMigration";
import {
  getOwnerProgressionBackupSyncState,
  markOwnerProgressionBackupSynced,
  recordOwnerProgressionBackupConflict,
  recordOwnerProgressionBackupFailure,
} from "@/services/sync/ownerProgressionBackupSyncStateService";
import { runAutomaticProgressionSync } from "@/services/sync/automaticProgressionSyncCoordinator";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/supabase/ownerProgressionBackupRepository", () => ({
  getOwnerProgressionBackup: jest.fn(),
  saveOwnerProgressionBackup: jest.fn(),
  OwnerProgressionBackupConflictError: class OwnerProgressionBackupConflictError extends Error {
    constructor(expectedRevision: number | null, currentRevision: number | null) {
      super("owner backup conflict");
      Object.assign(this, { expectedRevision, currentRevision });
    }
  },
}));
jest.mock("@/services/sync/progressionSyncStateService", () => ({
  listPendingProgressionSyncRecords: jest.fn(),
}));
jest.mock("@/services/sync/ownerProgressionBackupExporter", () => ({
  exportLocalOwnerProgressionBackup: jest.fn(),
}));
jest.mock("@/services/sync/ownerProgressionBackupLegacyMigration", () => ({
  migrateLegacyCloudSnapshotsToOwnerBackup: jest.fn(),
}));
jest.mock("@/services/sync/ownerProgressionBackupSyncStateService", () => ({
  getOwnerProgressionBackupSyncState: jest.fn(),
  markOwnerProgressionBackupSynced: jest.fn(),
  recordOwnerProgressionBackupConflict: jest.fn(),
  recordOwnerProgressionBackupFailure: jest.fn(),
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;
const record = {
  playerTag,
  generation: 4,
  syncedGeneration: 3,
  dirtyAtMs: 1,
  lastSyncedAtMs: 0,
  cloudRevision: 3,
  retryCount: 0,
  retryAtMs: null,
  errorCode: null,
  conflictRevision: null,
  restoreDeferred: false,
};
const localBackup = {
  state: { format: "clash-one.owner-progression", accounts: [] },
  stateSchemaVersion: 1,
  clientUpdatedAt: "2026-12-04T10:00:00.000Z",
};
const cloudBackup = {
  owner_user_id: "user_123",
  state_schema_version: 1,
  revision: 3,
  state: localBackup.state,
  client_updated_at: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-01T00:00:00.000Z",
};

describe("automaticProgressionSyncCoordinator", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (listPendingProgressionSyncRecords as jest.Mock).mockResolvedValue([record]);
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: 3,
      lastSyncedAtMs: 0,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    });
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(cloudBackup);
    (exportLocalOwnerProgressionBackup as jest.Mock).mockResolvedValue(localBackup);
    (saveOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloudBackup,
      revision: 4,
    });
    (migrateLegacyCloudSnapshotsToOwnerBackup as jest.Mock).mockResolvedValue(null);
    (markOwnerProgressionBackupSynced as jest.Mock).mockResolvedValue(undefined);
    (recordOwnerProgressionBackupConflict as jest.Mock).mockResolvedValue(undefined);
    (recordOwnerProgressionBackupFailure as jest.Mock).mockResolvedValue(undefined);
  });

  it("captures every village and writes one owner-wide CAS revision", async () => {
    const summary = await runAutomaticProgressionSync(client);

    expect(exportLocalOwnerProgressionBackup).toHaveBeenCalledTimes(1);
    expect(saveOwnerProgressionBackup).toHaveBeenCalledWith(client, {
      state: localBackup.state,
      stateSchemaVersion: 1,
      expectedRevision: 3,
      clientUpdatedAt: localBackup.clientUpdatedAt,
    });
    expect(markOwnerProgressionBackupSynced).toHaveBeenCalledWith({
      revision: 4,
      records: [record],
    });
    expect(summary.uploaded).toBe(1);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("creates the first owner backup only when no cloud or legacy backup exists", async () => {
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: null,
      lastSyncedAtMs: null,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    });
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(null);
    (saveOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloudBackup,
      revision: 1,
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(migrateLegacyCloudSnapshotsToOwnerBackup).toHaveBeenCalledWith(client);
    expect(saveOwnerProgressionBackup).toHaveBeenCalledWith(client, expect.objectContaining({
      expectedRevision: null,
    }));
    expect(summary.uploaded).toBe(1);
  });

  it("migrates existing per-village cloud snapshots before allowing a first owner upload", async () => {
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: null,
      lastSyncedAtMs: null,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    });
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(null);
    (migrateLegacyCloudSnapshotsToOwnerBackup as jest.Mock).mockResolvedValue({
      ...cloudBackup,
      revision: 1,
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupConflict).toHaveBeenCalledWith(
      1,
      "OWNER_BACKUP_RESTORE_REQUIRED",
    );
    expect(exportLocalOwnerProgressionBackup).not.toHaveBeenCalled();
    expect(summary.conflicted).toBe(1);
  });

  it("requires a restore or explicit keep-local decision on a new device", async () => {
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: null,
      lastSyncedAtMs: null,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    });
    (listPendingProgressionSyncRecords as jest.Mock).mockResolvedValue([]);

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupConflict).toHaveBeenCalledWith(
      3,
      "OWNER_BACKUP_RESTORE_REQUIRED",
    );
    expect(exportLocalOwnerProgressionBackup).not.toHaveBeenCalled();
    expect(summary.conflicted).toBe(1);
  });

  it("pauses every village when the owner has deferred restore", async () => {
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: null,
      lastSyncedAtMs: null,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: 3,
      restoreDeferred: true,
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(getOwnerProgressionBackup).toHaveBeenCalled();
    expect(exportLocalOwnerProgressionBackup).not.toHaveBeenCalled();
    expect(summary.deferred).toBe(1);
  });

  it("preserves a conflict when the owner revision has drifted", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloudBackup,
      revision: 4,
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupConflict).toHaveBeenCalledWith(
      4,
      "OWNER_PROGRESSION_BACKUP_CONFLICT",
    );
    expect(saveOwnerProgressionBackup).not.toHaveBeenCalled();
    expect(summary.conflicted).toBe(1);
  });

  it("does not overwrite a malformed owner snapshot even when its revision matches", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloudBackup,
      state: { format: "invalid", accounts: [] },
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupConflict).toHaveBeenCalledWith(
      3,
      "OWNER_BACKUP_INVALID_STATE",
    );
    expect(saveOwnerProgressionBackup).not.toHaveBeenCalled();
    expect(summary.conflicted).toBe(1);
  });
  it("persists bounded retry metadata for network failures", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockRejectedValue(new Error("offline"));

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: "SYNC_NETWORK_OR_SERVER_ERROR",
        retryAtMs: expect.any(Number),
      }),
    );
    expect(summary.failed).toBe(1);
  });

  it("handles a create/update CAS race without overwriting the newer revision", async () => {
    (getOwnerProgressionBackupSyncState as jest.Mock).mockResolvedValue({
      cloudRevision: null,
      lastSyncedAtMs: null,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    });
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(null);
    (saveOwnerProgressionBackup as jest.Mock).mockRejectedValue(
      new OwnerProgressionBackupConflictError(null, 8),
    );

    const summary = await runAutomaticProgressionSync(client);

    expect(recordOwnerProgressionBackupConflict).toHaveBeenCalledWith(
      8,
      "OWNER_PROGRESSION_BACKUP_CONFLICT",
    );
    expect(summary.conflicted).toBe(1);
  });
});
