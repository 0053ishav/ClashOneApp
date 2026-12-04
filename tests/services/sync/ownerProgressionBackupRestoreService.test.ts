import type * as SQLite from "expo-sqlite";
import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { getOwnerProgressionBackup } from "@/services/supabase/ownerProgressionBackupRepository";
import {
  applyProgressionSnapshotRestoreInTransaction,
  readLocalProgressionPresenceInDatabase,
  validateAndMapState,
} from "@/services/sync/progressionSnapshotRestoreService";
import { restoreOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupRestoreService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));
jest.mock("@/services/supabase/ownerProgressionBackupRepository", () => ({
  getOwnerProgressionBackup: jest.fn(),
  OwnerProgressionBackupConflictError: class OwnerProgressionBackupConflictError extends Error {
    constructor(expectedRevision: number | null, currentRevision: number | null) {
      super("owner revision conflict");
      Object.assign(this, { expectedRevision, currentRevision });
    }
  },
}));
jest.mock("@/services/sync/progressionSnapshotRestoreService", () => ({
  applyProgressionSnapshotRestoreInTransaction: jest.fn(),
  readLocalProgressionPresenceInDatabase: jest.fn(),
  validateAndMapState: jest.fn(() => ({ collections: {}, singletons: {} })),
}));

const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;
const playerA = "#AAA123" as PlayerTag;
const playerB = "#BBB123" as PlayerTag;
const state = {
  format: "clash-one.owner-progression" as const,
  accounts: [
    {
      playerTag: playerA,
      accountName: "Main",
      displayColor: "#ffffff",
      townHallLevel: 18,
      builderCount: 6,
      builderBaseBuilderCount: 2,
      progression: {
        format: "clash-one.progression" as const,
        structureInstances: [],
        plannerPlans: [],
        plannerPlanItems: [],
        upgrades: [],
        entities: [],
        buildingProgress: [],
        magicItemInventory: [],
        activeMagicEffects: [],
        magicItemUsageEvents: [],
        importedBoosts: null,
        goldPassSettings: null,
        reEngagementBoostSettings: null,
      },
    },
    {
      playerTag: playerB,
      accountName: "Builder",
      displayColor: "#000000",
      townHallLevel: 10,
      builderCount: 5,
      builderBaseBuilderCount: 3,
      progression: {
        format: "clash-one.progression" as const,
        structureInstances: [],
        plannerPlans: [],
        plannerPlanItems: [],
        upgrades: [],
        entities: [],
        buildingProgress: [],
        magicItemInventory: [],
        activeMagicEffects: [],
        magicItemUsageEvents: [],
        importedBoosts: null,
        goldPassSettings: null,
        reEngagementBoostSettings: null,
      },
    },
  ],
};
const cloud = {
  owner_user_id: ownerContext.ownerUserId,
  state_schema_version: 1,
  revision: 9,
  state,
  client_updated_at: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-03T00:00:00.000Z",
};

describe("ownerProgressionBackupRestoreService", () => {
  const runAsync = jest.fn();
  const getAllAsync = jest.fn();
  const getFirstAsync = jest.fn();
  const txn = { runAsync, getAllAsync, getFirstAsync };
  const db = {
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
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(cloud);
    (readLocalProgressionPresenceInDatabase as jest.Mock)
      .mockResolvedValueOnce("non_empty")
      .mockResolvedValueOnce("empty");
    getAllAsync.mockImplementation(async (sql: string) =>
      sql.includes("SELECT player_tag FROM accounts") ? [{ player_tag: "#LOCAL1" }] : [],
    );
    runAsync.mockResolvedValue({ changes: 1 });
  });

  it("restores all villages and owner revision in one SQLite transaction", async () => {
    const result = await restoreOwnerProgressionBackup({
      client,
      expectedCloudRevision: 9,
      confirmedState: state,
    });

    expect(result).toMatchObject({
      restoredRevision: 9,
      restoredVillageCount: 2,
      removedLocalOnlyVillageCount: 1,
    });
    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(applyProgressionSnapshotRestoreInTransaction).toHaveBeenCalledTimes(2);
    expect(applyProgressionSnapshotRestoreInTransaction).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        playerTag: playerA,
        expectedPresence: "non_empty",
        cloudRevision: 9,
      }),
    );
    expect(applyProgressionSnapshotRestoreInTransaction).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        playerTag: playerB,
        expectedPresence: "empty",
        cloudRevision: 9,
      }),
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO owner_progression_backup_state"),
      expect.arrayContaining([ownerContext.ownerUserId, 9, expect.any(Number)]),
    );
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("rejects a stale owner revision before opening the local transaction", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloud,
      revision: 10,
    });

    await expect(
      restoreOwnerProgressionBackup({
        client,
        expectedCloudRevision: 9,
        confirmedState: state,
      }),
    ).rejects.toMatchObject({
      expectedRevision: 9,
      currentRevision: 10,
    });

    expect(db.withExclusiveTransactionAsync).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  it("rolls back the owner transaction when any village restore fails", async () => {
    (applyProgressionSnapshotRestoreInTransaction as jest.Mock)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("SQLITE_CONSTRAINT"));

    await expect(
      restoreOwnerProgressionBackup({
        client,
        expectedCloudRevision: 9,
        confirmedState: state,
      }),
    ).rejects.toThrow("SQLITE_CONSTRAINT");

    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(runAsync).not.toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO owner_progression_backup_state"),
      expect.any(Array),
    );
  });
});
