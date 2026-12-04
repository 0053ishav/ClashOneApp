import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { inspectCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotReadService";
import { syncLocalProgressionToCloud } from "@/services/sync/progressionSyncService";
import {
  listPendingProgressionSyncRecords,
  markProgressionGenerationSynced,
  recordProgressionSyncConflict,
  recordProgressionSyncFailure,
} from "@/services/sync/progressionSyncStateService";
import { runAutomaticProgressionSync } from "@/services/sync/automaticProgressionSyncCoordinator";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/sync/progressionSnapshotReadService", () => ({
  inspectCloudProgressionSnapshot: jest.fn(),
}));
jest.mock("@/services/sync/progressionSyncService", () => ({
  syncLocalProgressionToCloud: jest.fn(),
}));
jest.mock("@/services/sync/progressionSyncStateService", () => ({
  listPendingProgressionSyncRecords: jest.fn(),
  markProgressionGenerationSynced: jest.fn(),
  recordProgressionSyncConflict: jest.fn(),
  recordProgressionSyncFailure: jest.fn(),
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
  cloudRevision: null,
  retryCount: 0,
  retryAtMs: null,
  errorCode: null,
  conflictRevision: null,
};

describe("automaticProgressionSyncCoordinator", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (listPendingProgressionSyncRecords as jest.Mock).mockResolvedValue([record]);
    (markProgressionGenerationSynced as jest.Mock).mockResolvedValue(true);
    (recordProgressionSyncConflict as jest.Mock).mockResolvedValue(true);
    (recordProgressionSyncFailure as jest.Mock).mockResolvedValue(true);
    (syncLocalProgressionToCloud as jest.Mock).mockResolvedValue({
      revision: 8,
      stateSchemaVersion: 1,
      updatedAt: "2026-12-03T10:00:00.000Z",
    });
  });

  it("does not inspect or upload a village whose restore was deferred", async () => {
    (listPendingProgressionSyncRecords as jest.Mock).mockResolvedValue([{
      ...record,
      restoreDeferred: true,
    }]);

    const summary = await runAutomaticProgressionSync(client);

    expect(inspectCloudProgressionSnapshot).not.toHaveBeenCalled();
    expect(syncLocalProgressionToCloud).not.toHaveBeenCalled();
    expect(summary.deferred).toBe(1);
  });

  it("creates the first backup only when cloud is absent and local progression is non-empty", async () => {
    (inspectCloudProgressionSnapshot as jest.Mock).mockResolvedValue({
      status: "not_found",
      playerTag,
      localPresence: "non_empty",
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(syncLocalProgressionToCloud).toHaveBeenCalledWith({
      client,
      playerTag,
      expectedRevision: null,
    });
    expect(markProgressionGenerationSynced).toHaveBeenCalledWith(
      expect.objectContaining({ playerTag, generation: 4, cloudRevision: 8 }),
    );
    expect(summary.uploaded).toBe(1);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("does not overwrite a cloud snapshot when this device has no revision baseline", async () => {
    (inspectCloudProgressionSnapshot as jest.Mock).mockResolvedValue({
      status: "available",
      playerTag,
      localPresence: "non_empty",
      cloud: {
        revision: 12,
        stateSchemaVersion: 1,
        createdAt: "",
        updatedAt: "",
        clientUpdatedAt: null,
      },
      state: { format: "clash-one.progression" },
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(syncLocalProgressionToCloud).not.toHaveBeenCalled();
    expect(recordProgressionSyncConflict).toHaveBeenCalledWith({
      playerTag,
      generation: 4,
      currentCloudRevision: 12,
    });
    expect(summary.conflicted).toBe(1);
  });

  it("refuses to auto-upload an empty local aggregate over a cloud snapshot", async () => {
    (listPendingProgressionSyncRecords as jest.Mock).mockResolvedValue([{
      ...record,
      cloudRevision: 7,
    }]);
    (inspectCloudProgressionSnapshot as jest.Mock).mockResolvedValue({
      status: "available",
      playerTag,
      localPresence: "empty",
      cloud: {
        revision: 7,
        stateSchemaVersion: 1,
        createdAt: "",
        updatedAt: "",
        clientUpdatedAt: null,
      },
      state: { format: "clash-one.progression" },
    });

    const summary = await runAutomaticProgressionSync(client);

    expect(syncLocalProgressionToCloud).not.toHaveBeenCalled();
    expect(recordProgressionSyncConflict).toHaveBeenCalledWith({
      playerTag,
      generation: 4,
      currentCloudRevision: 7,
    });
    expect(summary.conflicted).toBe(1);
  });

  it("retries network failures with persisted backoff metadata", async () => {
    (inspectCloudProgressionSnapshot as jest.Mock).mockRejectedValue(new Error("offline"));

    const summary = await runAutomaticProgressionSync(client);

    expect(recordProgressionSyncFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        playerTag,
        generation: 4,
        errorCode: "SYNC_NETWORK_OR_SERVER_ERROR",
        retryAtMs: expect.any(Number),
      }),
    );
    expect(summary.failed).toBe(1);
  });
});
