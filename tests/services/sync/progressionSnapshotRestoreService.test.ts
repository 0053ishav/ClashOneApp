import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  captureAuthenticatedOwnerContext,
  assertAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { getProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";
import { restoreCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotRestoreService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));

jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

jest.mock("@/services/supabase/progressionSnapshotRepository", () => ({
  getProgressionSnapshot: jest.fn(),
  ProgressionSnapshotConflictError: class ProgressionSnapshotConflictError extends Error {
    constructor(
      mockExpectedRevision: number | null,
      mockCurrentRevision: number | null,
    ) {
      super("The cloud progression changed since this device last read it.");
      Object.assign(this, {
        expectedRevision: mockExpectedRevision,
        currentRevision: mockCurrentRevision,
      });
    }
  },
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;

const state = {
  format: "clash-one.progression" as const,
  structureInstances: [
    {
      id: "structure-1",
      village: "home",
      dataId: 100,
      instanceNumber: 1,
      currentLevel: 8,
      superchargeLevel: 0,
      identityConfidence: "stable",
    },
  ],
  plannerPlans: [
    {
      id: "plan-1",
      village: "home",
      name: "Upgrade plan",
      createdAtMs: 100,
      updatedAtMs: 200,
      snapshotAtMs: null,
    },
  ],
  plannerPlanItems: [
    {
      id: "item-1",
      planId: "plan-1",
      candidateId: "building-100",
      targetLevel: 9,
      laneJson: '{"builder":1}',
      userOrder: 0,
      createdAtMs: 110,
      updatedAtMs: 120,
      structureInstanceId: "structure-1",
    },
  ],
  upgrades: [],
  entities: [],
  buildingProgress: [],
  magicItemInventory: [{ itemId: "book-of-building", quantity: 1 }],
  activeMagicEffects: [],
  magicItemUsageEvents: [],
  importedBoosts: null,
  goldPassSettings: null,
  reEngagementBoostSettings: null,
};

const cloudSnapshot = {
  player_tag: playerTag,
  revision: 7,
  state_schema_version: 1,
  state,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-02T10:00:00.000Z",
  client_updated_at: "2026-12-02T09:59:00.000Z",
};

describe("progressionSnapshotRestoreService", () => {
  const getFirstAsync = jest.fn();
  const getAllAsync = jest.fn();
  const runAsync = jest.fn();
  const txn = { getFirstAsync, getAllAsync, runAsync };
  let transactionRolledBack = false;
  const db = {
    getFirstAsync,
    withExclusiveTransactionAsync: jest.fn(
      async (task: (transaction: typeof txn) => Promise<void>) => {
        try {
          await task(txn);
        } catch (error) {
          transactionRolledBack = true;
          throw error;
        }
      },
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db,
    });
    getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM accounts")) return { player_tag: playerTag };
      if (sql.includes("SELECT CASE WHEN")) return { has_progression: 0 };
      return null;
    });
    runAsync.mockResolvedValue({ changes: 1 });
    getAllAsync.mockResolvedValue([]);
    transactionRolledBack = false;
    (getProgressionSnapshot as jest.Mock).mockResolvedValue(cloudSnapshot);
  });

  it("restores all aggregate groups transactionally and preserves account metadata", async () => {
    const result = await restoreCloudProgressionSnapshot({
      client,
      playerTag,
      expectedCloudRevision: 7,
      confirmation: "restore_into_empty_local_account",
      state,
    });

    expect(result).toMatchObject({
      playerTag,
      restoredRevision: 7,
    });
    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(getAllAsync).toHaveBeenCalledWith("PRAGMA foreign_key_check");
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO progression_sync_state"),
      [ownerContext.ownerUserId, playerTag, expect.any(Number), 7],
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO planner_plans"),
      expect.any(Array),
    );
    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO planner_plan_items"),
      expect.any(Array),
    );

    const sql = runAsync.mock.calls.map(([statement]) => statement as string);
    const planInsertIndex = sql.findIndex((statement) =>
      statement.includes("INSERT INTO planner_plans"),
    );
    const planItemInsertIndex = sql.findIndex((statement) =>
      statement.includes("INSERT INTO planner_plan_items"),
    );
    expect(planInsertIndex).toBeGreaterThanOrEqual(0);
    expect(planItemInsertIndex).toBeGreaterThan(planInsertIndex);

    // The snapshot contract is camelCase; INSERT statements must target the
    // real snake_case SQLite schema rather than wire-format property names.
    expect(sql).toContain(
      "INSERT INTO structure_instances (owner_user_id, account_player_tag, id, village, data_id, instance_number, current_level, supercharge_level, identity_confidence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(sql).toContain(
      "INSERT INTO planner_plans (owner_user_id, account_player_tag, id, village, name, created_at_ms, updated_at_ms, snapshot_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(sql).toContain(
      "INSERT INTO planner_plan_items (owner_user_id, account_player_tag, id, plan_id, candidate_id, target_level, lane_json, user_order, created_at_ms, updated_at_ms, structure_instance_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    expect(sql).toContain(
      "INSERT INTO magic_item_inventory (owner_user_id, account_player_tag, item_id, quantity) VALUES (?, ?, ?, ?)",
    );
    expect(sql.join("\\n")).not.toMatch(/\b(dataId|createdAtMs|planId|itemId|targetLevel)\b/);
    expect(sql.every((statement) => !statement.includes("DELETE FROM accounts"))).toBe(true);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("rejects a stale cloud revision before opening a local transaction", async () => {
    (getProgressionSnapshot as jest.Mock).mockResolvedValue({
      ...cloudSnapshot,
      revision: 8,
    });

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state,
      }),
    ).rejects.toMatchObject({
      expectedRevision: 7,
      currentRevision: 8,
    });

    expect(db.withExclusiveTransactionAsync).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  it("rejects an invalid confirmation value before opening the database", async () => {
    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "skip_confirmation" as never,
        state,
      }),
    ).rejects.toThrow("INVALID_RESTORE_CONFIRMATION");

    expect(openAuthenticatedOwnerDatabase).not.toHaveBeenCalled();
  });

  it("compares the original candidate if the caller mutates it during cloud revalidation", async () => {
    let resolveCloudSnapshot!: (snapshot: typeof cloudSnapshot) => void;
    const pendingCloudSnapshot = new Promise<typeof cloudSnapshot>((resolve) => {
      resolveCloudSnapshot = resolve;
    });
    (getProgressionSnapshot as jest.Mock).mockReturnValue(pendingCloudSnapshot);

    const mutableState = {
      ...state,
      plannerPlans: [] as typeof state.plannerPlans,
    };
    const restorePromise = restoreCloudProgressionSnapshot({
      client,
      playerTag,
      expectedCloudRevision: 7,
      confirmation: "restore_into_empty_local_account",
      state: mutableState,
    });

    // Change the input back to the cloud candidate after restore has captured it.
    mutableState.plannerPlans = state.plannerPlans;
    resolveCloudSnapshot(cloudSnapshot);

    await expect(restorePromise).rejects.toThrow("RESTORE_CANDIDATE_CHANGED");
    expect(db.withExclusiveTransactionAsync).not.toHaveBeenCalled();
    expect(runAsync).not.toHaveBeenCalled();
  });

  it("requires renewed confirmation if local progression is no longer empty", async () => {
    getFirstAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM accounts")) return { player_tag: playerTag };
      if (sql.includes("SELECT CASE WHEN")) return { has_progression: 1 };
      return null;
    });

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state,
      }),
    ).rejects.toThrow("RESTORE_LOCAL_STATE_CHANGED_RECONFIRMATION_REQUIRED");

    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(transactionRolledBack).toBe(true);
    expect(runAsync).not.toHaveBeenCalled();
  });

  it("rolls back every local write if an insert fails", async () => {
    runAsync.mockImplementation(async (sql: string) => {
      if (sql.includes("INSERT INTO planner_plan_items")) {
        throw new Error("SQLITE_CONSTRAINT");
      }
      return { changes: 1 };
    });

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state,
      }),
    ).rejects.toThrow("SQLITE_CONSTRAINT");

    expect(transactionRolledBack).toBe(true);
  });

  it("rolls back when the final SQLite foreign-key check finds a violation", async () => {
    getAllAsync.mockResolvedValue([
      { table: "planner_plan_items", rowid: 1, parent: "planner_plans", fkid: 0 },
    ]);

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state,
      }),
    ).rejects.toThrow("RESTORE_FOREIGN_KEY_VIOLATION:planner_plan_items:planner_plans:0");

    expect(transactionRolledBack).toBe(true);
  });

  it("rejects unknown row fields before touching the database", async () => {
    const invalidState = {
      ...state,
      structureInstances: [
        {
          ...state.structureInstances[0]!,
          ownerUserId: "attacker-controlled",
        },
      ],
    };

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state: invalidState,
      }),
    ).rejects.toThrow("INVALID_RESTORE_ROW_FIELDS:structureInstances");

    expect(openAuthenticatedOwnerDatabase).not.toHaveBeenCalled();
  });

  it("rejects non-integer SQLite values before touching the database", async () => {
    const invalidState = {
      ...state,
      magicItemInventory: [{ itemId: "book-of-building", quantity: 1.5 }],
    };

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state: invalidState,
      }),
    ).rejects.toThrow("INVALID_RESTORE_ROW_VALUE:magicItemInventory:quantity");

    expect(openAuthenticatedOwnerDatabase).not.toHaveBeenCalled();
  });

  it("rejects a candidate whose contents no longer match the cloud revision", async () => {
    const alteredState = {
      ...state,
      plannerPlans: [],
    };

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state: alteredState,
      }),
    ).rejects.toThrow("RESTORE_CANDIDATE_CHANGED");

    expect(db.withExclusiveTransactionAsync).not.toHaveBeenCalled();
  });

  it("rejects a missing local account without starting a transaction", async () => {
    getFirstAsync.mockResolvedValue(null);

    await expect(
      restoreCloudProgressionSnapshot({
        client,
        playerTag,
        expectedCloudRevision: 7,
        confirmation: "restore_into_empty_local_account",
        state,
      }),
    ).rejects.toThrow("RESTORE_LOCAL_ACCOUNT_MISSING");

    expect(db.withExclusiveTransactionAsync).not.toHaveBeenCalled();
  });
});
