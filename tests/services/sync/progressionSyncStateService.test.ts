import type { PlayerTag } from "@/types/identity";
import { assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  listPendingProgressionSyncRecords,
  listProgressionSyncRecords,
  markProgressionGenerationSynced,
  resolveProgressionSyncConflictUsingLocal,
  deferProgressionRestore,
  refreshProgressionSyncConflictRevision,
} from "@/services/sync/progressionSyncStateService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };
const runAsync = jest.fn();
const getAllAsync = jest.fn();
const db = { runAsync, getAllAsync };

describe("progressionSyncStateService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    runAsync.mockResolvedValue({ changes: 1 });
    getAllAsync.mockResolvedValue([]);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db,
    });
  });

  it("consumes an empty generation without recording a false cloud backup timestamp", async () => {
    await expect(markProgressionGenerationSynced({
      playerTag,
      generation: 3,
      cloudRevision: null,
      syncedAtMs: 1234,
    })).resolves.toBe(true);

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("last_synced_at_ms = CASE WHEN ? IS NULL"),
      [3, 3, null, 1234, null, ownerContext.ownerUserId, playerTag, 3, 3],
    );
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalledWith(ownerContext);
  });

  it("only acknowledges the captured generation, preserving newer local writes", async () => {
    await markProgressionGenerationSynced({
      playerTag,
      generation: 5,
      cloudRevision: 9,
      syncedAtMs: 5678,
    });

    const [sql, params] = runAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("generation >= ?");
    expect(sql).toContain("synced_generation < ?");
    expect(params).toEqual([
      5,
      5,
      9,
      5678,
      9,
      ownerContext.ownerUserId,
      playerTag,
      5,
      5,
    ]);
  });

  it("lists all sync records scoped to the authenticated owner", async () => {
    getAllAsync.mockResolvedValue([{
      player_tag: playerTag,
      generation: 4,
      synced_generation: 4,
      dirty_at_ms: null,
      last_synced_at_ms: 300,
      cloud_revision: 8,
      retry_count: 0,
      retry_at_ms: null,
      error_code: null,
      conflict_revision: null,
    }]);

    await expect(listProgressionSyncRecords()).resolves.toEqual([{
      playerTag,
      generation: 4,
      syncedGeneration: 4,
      dirtyAtMs: null,
      lastSyncedAtMs: 300,
      cloudRevision: 8,
      retryCount: 0,
      retryAtMs: null,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    }]);

    expect(getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ?"),
      [ownerContext.ownerUserId],
    );
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalledWith(ownerContext);
  });

  it("clears a conflict only for the exact generation and cloud revision the user accepted", async () => {
    await expect(resolveProgressionSyncConflictUsingLocal({
      playerTag,
      generation: 6,
      expectedCloudRevision: 11,
    })).resolves.toBe(true);

    const [sql, params] = runAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("error_code = 'PROGRESSION_SNAPSHOT_CONFLICT'");
    expect(sql).toContain("conflict_revision IS ?");
    expect(sql).toContain("restore_deferred = 0");
    expect(sql).toContain("generation = CASE");
    expect(sql).toContain("generation = ?");
    expect(params).toEqual([
      11,
      ownerContext.ownerUserId,
      playerTag,
      6,
      11,
    ]);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalledWith(ownerContext);
  });

  it("persists an intentional restore deferral without recording a sync error", async () => {
    await expect(deferProgressionRestore({
      playerTag,
      generation: 7,
      expectedCloudRevision: 12,
    })).resolves.toBe(true);

    const [sql, params] = runAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("restore_deferred = 1");
    expect(sql).toContain("error_code = NULL");
    expect(params).toEqual([12, ownerContext.ownerUserId, playerTag, 7]);
  });

  it("creates a deferred marker when an empty village has no sync row yet", async () => {
    await expect(deferProgressionRestore({
      playerTag,
      generation: null,
      expectedCloudRevision: 14,
    })).resolves.toBe(true);

    const [sql, params] = runAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO progression_sync_state");
    expect(sql).toContain("ON CONFLICT(owner_user_id, player_tag) DO UPDATE");
    expect(sql).toContain("restore_deferred = 1");
    expect(params).toEqual([ownerContext.ownerUserId, playerTag, 14]);
  });

  it("refreshes only the exact observed conflict revision without resolving the pause", async () => {
    await expect(refreshProgressionSyncConflictRevision({
      playerTag,
      generation: 8,
      expectedPreviousCloudRevision: 12,
      currentCloudRevision: 13,
    })).resolves.toBe(true);

    const [sql, params] = runAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("SET conflict_revision = ?");
    expect(sql).toContain("restore_deferred = 1");
    expect(sql).toContain("generation > synced_generation OR restore_deferred = 1");
    expect(sql).toContain("conflict_revision IS ?");
    expect(params).toEqual([13, ownerContext.ownerUserId, playerTag, 8, 12]);
  });

  it("does not schedule deferred villages for automatic upload", async () => {
    await listPendingProgressionSyncRecords();
    const [sql, params] = getAllAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("restore_deferred = 0");
    expect(params).toEqual([ownerContext.ownerUserId]);
  });

  it("maps pending database rows into explicit domain records", async () => {
    getAllAsync.mockResolvedValue([{
      player_tag: playerTag,
      generation: 4,
      synced_generation: 2,
      dirty_at_ms: 100,
      last_synced_at_ms: null,
      cloud_revision: 7,
      retry_count: 1,
      retry_at_ms: 200,
      error_code: null,
      conflict_revision: null,
    }]);

    await expect(listPendingProgressionSyncRecords()).resolves.toEqual([{
      playerTag,
      generation: 4,
      syncedGeneration: 2,
      dirtyAtMs: 100,
      lastSyncedAtMs: null,
      cloudRevision: 7,
      retryCount: 1,
      retryAtMs: 200,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: false,
    }]);
  });
});
