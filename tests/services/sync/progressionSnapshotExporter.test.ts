import type { PlayerTag } from "@/types/identity";

import { assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { exportLocalProgressionSnapshot } from "@/services/sync/progressionSnapshotExporter";

jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

jest.mock("@/services/authenticatedOwnerContext", () => ({
  assertAuthenticatedOwnerContext: jest.fn(),
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };

describe("progressionSnapshotExporter", () => {
  const getAllAsync = jest.fn();
  const getFirstAsync = jest.fn();
  const transactionDb = { getAllAsync, getFirstAsync };
  const db = {
    withExclusiveTransactionAsync: jest.fn(
      async (task: (txn: typeof transactionDb) => Promise<void>) =>
        task(transactionDb),
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db,
    });
    getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM accounts")) return { player_tag: playerTag };
      return null;
    });
    getAllAsync.mockResolvedValue([]);
  });

  it("exports all progression collections as a complete v1 aggregate", async () => {
    getAllAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM structure_instances")) {
        return [{ id: "structure-1", dataId: 100, currentLevel: 8 }];
      }
      if (sql.includes("FROM upgrades")) {
        return [{ id: "upgrade-1", startTime: 1000 }];
      }
      return [];
    });

    const result = await exportLocalProgressionSnapshot(playerTag);

    expect(result.state).toEqual({
      format: "clash-one.progression",
      structureInstances: [{ id: "structure-1", dataId: 100, currentLevel: 8 }],
      plannerPlans: [],
      plannerPlanItems: [],
      upgrades: [{ id: "upgrade-1", startTime: 1000 }],
      entities: [],
      buildingProgress: [],
      magicItemInventory: [],
      activeMagicEffects: [],
      magicItemUsageEvents: [],
      importedBoosts: null,
      goldPassSettings: null,
      reEngagementBoostSettings: null,
    });
    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(result.stateSchemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(result.clientUpdatedAt))).toBe(false);
    expect(result.state).not.toHaveProperty("ownerUserId");
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalledWith(ownerContext);
  });

  it("scopes every progression read by the authenticated owner and player tag", async () => {
    await exportLocalProgressionSnapshot(playerTag);

    expect(getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("FROM accounts"),
      [ownerContext.ownerUserId, playerTag],
    );
    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(getAllAsync).toHaveBeenCalledTimes(9);

    for (const [sql, params] of getAllAsync.mock.calls) {
      expect(sql).toContain("owner_user_id = ?");
      expect(sql).toContain("account_player_tag = ?");
      expect(params).toEqual([ownerContext.ownerUserId, playerTag]);
    }
  });

  it("refuses to export a player tag that is not owned by the active user", async () => {
    getFirstAsync.mockResolvedValue(null);

    await expect(exportLocalProgressionSnapshot(playerTag)).rejects.toThrow(
      "SYNC_ACCOUNT_NOT_FOUND",
    );
    expect(getAllAsync).not.toHaveBeenCalled();
  });

  it("rejects an empty player tag before opening the database", async () => {
    await expect(
      exportLocalProgressionSnapshot("" as PlayerTag),
    ).rejects.toThrow("INVALID_ACCOUNT_TAG");

    expect(openAuthenticatedOwnerDatabase).not.toHaveBeenCalled();
  });
});
