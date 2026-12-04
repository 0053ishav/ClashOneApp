import type * as SQLite from "expo-sqlite";
import type { PlayerTag } from "@/types/identity";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  deferOwnerProgressionBackupRestore,
  getOwnerProgressionBackupSyncState,
  markOwnerProgressionBackupSynced,
  resolveOwnerProgressionBackupUsingLocal,
} from "@/services/sync/ownerProgressionBackupSyncStateService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

const ownerContext = { ownerUserId: "user_123" };
const playerTag = "#ABC123" as PlayerTag;

describe("ownerProgressionBackupSyncStateService", () => {
  const runAsync = jest.fn();
  const getFirstAsync = jest.fn();
  const txn = { runAsync };
  const db = {
    runAsync,
    getFirstAsync,
    withExclusiveTransactionAsync: jest.fn(async (task: (database: typeof txn) => Promise<void>) => {
      await task(txn);
    }),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db: db as unknown as SQLite.SQLiteDatabase,
    });
    runAsync.mockResolvedValue({ changes: 1 });
  });

  it("maps one owner-level revision and restore decision", async () => {
    getFirstAsync.mockResolvedValue({
      cloud_revision: 8,
      last_synced_at_ms: 100,
      retry_count: 2,
      retry_at_ms: 200,
      error_code: null,
      conflict_revision: null,
      restore_deferred: 1,
    });

    await expect(getOwnerProgressionBackupSyncState()).resolves.toEqual({
      cloudRevision: 8,
      lastSyncedAtMs: 100,
      retryCount: 2,
      retryAtMs: 200,
      errorCode: null,
      conflictRevision: null,
      restoreDeferred: true,
    });
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO owner_progression_backup_state"),
      [ownerContext.ownerUserId],
    );
  });

  it("defers the entire owner backup at the exact observed revision", async () => {
    await deferOwnerProgressionBackupRestore(12);

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("restore_deferred = 1"),
      [ownerContext.ownerUserId, 12],
    );
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("selects local data as source and dirties all villages", async () => {
    await resolveOwnerProgressionBackupUsingLocal(12);

    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("generation = CASE"),
      expect.arrayContaining([expect.any(Number), ownerContext.ownerUserId]),
    );
    expect(runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("SELECT owner_user_id, player_tag, 1, 0"),
      expect.arrayContaining([expect.any(Number), ownerContext.ownerUserId]),
    );
    expect(runAsync).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("INSERT INTO owner_progression_backup_state"),
      [ownerContext.ownerUserId, 12],
    );
  });

  it("acknowledges all captured village generations under one revision", async () => {
    await markOwnerProgressionBackupSynced({
      revision: 13,
      records: [{
        playerTag,
        generation: 5,
        syncedGeneration: 4,
        dirtyAtMs: 10,
        lastSyncedAtMs: 0,
        cloudRevision: 12,
        retryCount: 0,
        retryAtMs: null,
        errorCode: null,
        conflictRevision: null,
        restoreDeferred: false,
      }],
    });

    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(runAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("UPDATE progression_sync_state SET cloud_revision = ?"),
      [13, ownerContext.ownerUserId],
    );
    expect(runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("synced_generation = ?"),
      expect.arrayContaining([5, 5, expect.any(Number), 13, ownerContext.ownerUserId, playerTag, 5, 5]),
    );
    expect(runAsync).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("INSERT INTO owner_progression_backup_state"),
      [ownerContext.ownerUserId, 13, expect.any(Number)],
    );
  });
});
