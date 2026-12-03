import * as SQLite from "expo-sqlite";

import { initializeIsolatedDatabaseForDevTest } from "@/db/initDatabase";
import { toPlayerTag } from "@/types/identity";
import {
  applyProgressionSnapshotRestoreInTransaction,
  validateAndMapState,
} from "./progressionSnapshotRestoreService";
import {
  PROGRESSION_SNAPSHOT_FORMAT,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";

const TEST_OWNER_ID = "native-restore-owner-a";
const OTHER_OWNER_ID = "native-restore-owner-b";
const TEST_PLAYER_TAG = toPlayerTag("#TEST1");

const RESTORE_FIXTURE: ProgressionSnapshotStateV1 = {
  format: PROGRESSION_SNAPSHOT_FORMAT,
  structureInstances: [{
    id: "restore-structure-1",
    village: "home",
    dataId: 100,
    instanceNumber: 1,
    currentLevel: 10,
    superchargeLevel: 0,
    identityConfidence: "stable",
  }],
  plannerPlans: [{
    id: "restore-plan-1",
    village: "home",
    name: "Native restore plan",
    createdAtMs: 1000,
    updatedAtMs: 1001,
    snapshotAtMs: null,
  }],
  plannerPlanItems: [{
    id: "restore-plan-item-1",
    planId: "restore-plan-1",
    candidateId: "100",
    targetLevel: 11,
    laneJson: "[]",
    userOrder: 0,
    createdAtMs: 1000,
    updatedAtMs: 1001,
    structureInstanceId: "restore-structure-1",
  }],
  upgrades: [{
    id: "restore-upgrade-1",
    village: "home",
    dataId: 100,
    entity: "cannon",
    type: "building",
    subType: null,
    upgradeType: "NORMAL",
    builderType: "builder",
    builderSlot: "1",
    labSlot: null,
    currentLevel: 10,
    nextLevel: 11,
    startTime: 1000,
    durationMinutes: 60,
    finishTimestamp: 4600,
    isCompleted: 0,
    source: "manual",
    isCrafted: 0,
    moduleId: null,
    hasHelper: 0,
    recurrentHelper: 0,
    helperAppliedSeconds: 0,
    craftedModuleLevels: null,
    upgradeKind: "NORMAL",
    currentSuperchargeLevel: 0,
    nextSuperchargeLevel: 0,
    structureInstanceId: "restore-structure-1",
  }],
  entities: [{
    id: "restore-entity-1",
    dataId: 200,
    type: "troop",
    level: 5,
    cooldown: 0,
    isActive: 1,
  }],
  buildingProgress: [{
    id: "restore-building-progress-1",
    village: "home",
    dataId: 100,
    normalLevel: 10,
    buildingCount: 1,
    superchargeLevel: 0,
  }],
  magicItemInventory: [{
    itemId: "builder-potion",
    quantity: 2,
  }],
  activeMagicEffects: [{
    id: "restore-effect-1",
    itemId: "builder-potion",
    startedAt: 1000,
    expiresAt: 4600,
    village: "home",
  }],
  magicItemUsageEvents: [{
    eventId: "restore-usage-1",
    itemId: "builder-potion",
    itemType: "potion",
    quantity: 1,
    usedAt: 1000,
    source: "manual",
  }],
  importedBoosts: {
    builderBoostSeconds: 3600,
    labBoostSeconds: 1800,
    clocktowerBoostSeconds: 0,
    exportedAt: 1000,
  },
  goldPassSettings: {
    builderBoostPercent: 10,
    researchBoostPercent: 10,
  },
  reEngagementBoostSettings: {
    builderBoostPercent: 0,
    builderBoostExpiresAt: null,
    researchBoostPercent: 0,
    researchBoostExpiresAt: null,
  },
};

const PROGRESSION_TABLES = [
  "structure_instances",
  "planner_plans",
  "planner_plan_items",
  "upgrades",
  "entities",
  "building_progress",
  "magic_item_inventory",
  "active_magic_effects",
  "magic_item_usage_events",
  "imported_boosts",
  "gold_pass_settings",
  "re_engagement_boost_settings",
] as const;

async function countForAccount(
  db: SQLite.SQLiteDatabase,
  table: (typeof PROGRESSION_TABLES)[number],
  ownerUserId: string,
): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM ${table}
     WHERE owner_user_id = ? AND account_player_tag = ?`,
    [ownerUserId, TEST_PLAYER_TAG],
  );
  return row?.count ?? 0;
}

async function applyFixture(
  db: SQLite.SQLiteDatabase,
  mapped: ReturnType<typeof validateAndMapState>,
  expectedPresence: "empty" | "non_empty" = "non_empty",
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await applyProgressionSnapshotRestoreInTransaction({
      db: txn,
      ownerUserId: TEST_OWNER_ID,
      playerTag: TEST_PLAYER_TAG,
      mapped,
      expectedPresence,
      // The harness uses synthetic owner IDs in its disposable database.
      // The production entry point supplies the real Clerk context assertion.
      assertOwnerContext: () => undefined,
    });
  });
}

/**
 * Exercises the production migration chain and the exact internal restore
 * transaction against a disposable native Expo SQLite database.
 *
 * This is intentionally dev-only. It never opens coc_tracker.db and it never
 * exposes database/owner injection through restoreCloudProgressionSnapshot.
 */
export async function runNativeProgressionRestoreHarness(): Promise<string[]> {
  if (!__DEV__) {
    throw new Error("DEV_NATIVE_RESTORE_HARNESS_UNAVAILABLE");
  }

  const databaseName = `clash-one-native-restore-${Date.now()}.db`;
  const db = await SQLite.openDatabaseAsync(databaseName);
  const passed: string[] = [];

  try {
    await initializeIsolatedDatabaseForDevTest(db);
    await db.execAsync("PRAGMA foreign_keys = ON;");

    for (const [ownerUserId, accountName] of [
      [TEST_OWNER_ID, "Native Test Account"],
      [OTHER_OWNER_ID, "Other Owner Account"],
    ] as const) {
      await db.runAsync(
        `INSERT INTO accounts (
          owner_user_id, player_tag, account_name, display_color,
          townhall_level, builder_count, last_updated,
          notifications_enabled, builder_base_builder_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ownerUserId, TEST_PLAYER_TAG, accountName, "#ffffff", 16, 6, 1000, 1, 2],
      );
    }

    // Both owners deliberately share the same Clash player tag. Only the
    // selected owner's progression may be replaced.
    for (const [ownerUserId, id] of [
      [TEST_OWNER_ID, "old-owner-a-upgrade"],
      [OTHER_OWNER_ID, "other-owner-upgrade"],
    ] as const) {
      await db.runAsync(
        "INSERT INTO upgrades (owner_user_id, id, account_player_tag) VALUES (?, ?, ?)",
        [ownerUserId, id, TEST_PLAYER_TAG],
      );
    }

    const mapped = validateAndMapState(RESTORE_FIXTURE);

    // A stale empty-account confirmation must be rejected before any delete.
    let reconfirmationObserved = false;
    try {
      await applyFixture(db, mapped, "empty");
    } catch (error) {
      if (!String(error).includes("RESTORE_LOCAL_STATE_CHANGED_RECONFIRMATION_REQUIRED")) {
        throw error;
      }
      reconfirmationObserved = true;
    }
    if (!reconfirmationObserved) {
      throw new Error("NATIVE_RESTORE_CONFIRMATION_RECHECK_NOT_TRIGGERED");
    }
    const preConfirmationRow = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?",
      [TEST_OWNER_ID, TEST_PLAYER_TAG],
    );
    if (preConfirmationRow?.id !== "old-owner-a-upgrade") {
      throw new Error("NATIVE_RESTORE_CONFIRMATION_RECHECK_MUTATED_STATE");
    }
    passed.push("confirmation_recheck");

    // Fail after deletes and several inserts. The exclusive transaction must
    // roll the entire replacement back to the original local state.
    await db.execAsync(`
      CREATE TRIGGER fail_native_restore_entities
      BEFORE INSERT ON entities
      WHEN NEW.owner_user_id = '${TEST_OWNER_ID}'
      BEGIN
        SELECT RAISE(ABORT, 'native_restore_injected_failure');
      END;
    `);

    let rollbackObserved = false;
    try {
      await applyFixture(db, mapped);
    } catch (error) {
      if (!String(error).includes("native_restore_injected_failure")) {
        throw error;
      }
      rollbackObserved = true;
    }
    if (!rollbackObserved) {
      throw new Error("NATIVE_RESTORE_ROLLBACK_NOT_TRIGGERED");
    }

    const oldOwnerRow = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?",
      [TEST_OWNER_ID, TEST_PLAYER_TAG],
    );
    const partialStructure = await countForAccount(db, "structure_instances", TEST_OWNER_ID);
    if (oldOwnerRow?.id !== "old-owner-a-upgrade" || partialStructure !== 0) {
      throw new Error("NATIVE_RESTORE_ROLLBACK_STATE_MISMATCH");
    }
    passed.push("rollback");

    await db.execAsync("DROP TRIGGER fail_native_restore_entities;");

    // With exclusive transactions, the adapter's foreign-key PRAGMA may not
    // be inherited. The production executor's explicit check must reject an
    // invalid planner reference and roll back every preceding write.
    const invalidForeignKeyState = JSON.parse(
      JSON.stringify(RESTORE_FIXTURE),
    ) as ProgressionSnapshotStateV1;
    const invalidPlanItems = invalidForeignKeyState.plannerPlanItems as unknown as
      Array<Record<string, unknown>>;
    invalidPlanItems[0] = {
      ...invalidPlanItems[0],
      planId: "missing-plan",
    };

    let foreignKeyRejectionObserved = false;
    try {
      await applyFixture(db, validateAndMapState(invalidForeignKeyState));
    } catch (error) {
      if (!String(error).includes("RESTORE_FOREIGN_KEY_VIOLATION")) {
        throw error;
      }
      foreignKeyRejectionObserved = true;
    }
    if (!foreignKeyRejectionObserved) {
      throw new Error("NATIVE_RESTORE_INVALID_FOREIGN_KEY_WAS_ACCEPTED");
    }
    const afterForeignKeyFailure = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?",
      [TEST_OWNER_ID, TEST_PLAYER_TAG],
    );
    if (afterForeignKeyFailure?.id !== "old-owner-a-upgrade") {
      throw new Error("NATIVE_RESTORE_FOREIGN_KEY_ROLLBACK_FAILED");
    }
    passed.push("foreign_key_rejection_and_rollback");

    await applyFixture(db, mapped);

    for (const table of PROGRESSION_TABLES) {
      const count = await countForAccount(db, table, TEST_OWNER_ID);
      if (count !== 1) {
        throw new Error(`NATIVE_RESTORE_GROUP_COUNT_MISMATCH:${table}:${count}`);
      }
    }
    passed.push("all_12_groups");

    const readbackChecks = await Promise.all([
      db.getFirstAsync<{ current_level: number }>(
        "SELECT current_level FROM structure_instances WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ name: string }>(
        "SELECT name FROM planner_plans WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ candidate_id: string }>(
        "SELECT candidate_id FROM planner_plan_items WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ id: string; current_level: number }>(
        "SELECT id, current_level FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ level: number }>(
        "SELECT level FROM entities WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ normal_level: number }>(
        "SELECT normal_level FROM building_progress WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ quantity: number }>(
        "SELECT quantity FROM magic_item_inventory WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ expires_at: number }>(
        "SELECT expires_at FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ item_type: string }>(
        "SELECT item_type FROM magic_item_usage_events WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ builder_boost_seconds: number }>(
        "SELECT builder_boost_seconds FROM imported_boosts WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ builder_boost_percent: number }>(
        "SELECT builder_boost_percent FROM gold_pass_settings WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
      db.getFirstAsync<{ builder_boost_percent: number }>(
        "SELECT builder_boost_percent FROM re_engagement_boost_settings WHERE owner_user_id = ? AND account_player_tag = ?",
        [TEST_OWNER_ID, TEST_PLAYER_TAG],
      ),
    ]);

    const expectedValues = [10, "Native restore plan", "100", "restore-upgrade-1", 5, 10, 2, 4600, "potion", 3600, 10, 0];
    const actualValues = [
      readbackChecks[0]?.current_level,
      readbackChecks[1]?.name,
      readbackChecks[2]?.candidate_id,
      readbackChecks[3]?.id,
      readbackChecks[4]?.level,
      readbackChecks[5]?.normal_level,
      readbackChecks[6]?.quantity,
      readbackChecks[7]?.expires_at,
      readbackChecks[8]?.item_type,
      readbackChecks[9]?.builder_boost_seconds,
      readbackChecks[10]?.builder_boost_percent,
      readbackChecks[11]?.builder_boost_percent,
    ];
    if (JSON.stringify(actualValues) !== JSON.stringify(expectedValues)) {
      throw new Error("NATIVE_RESTORE_SNAPSHOT_READBACK_MISMATCH");
    }
    passed.push("snapshot_value_readback");
    passed.push("replacement");

    const plannerItem = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM planner_plan_items WHERE owner_user_id = ? AND account_player_tag = ?",
      [TEST_OWNER_ID, TEST_PLAYER_TAG],
    );
    if (plannerItem?.id !== "restore-plan-item-1") {
      throw new Error("NATIVE_RESTORE_PLANNER_CHILD_MISSING");
    }
    passed.push("planner_foreign_key_ordering");

    const otherOwnerRow = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?",
      [OTHER_OWNER_ID, TEST_PLAYER_TAG],
    );
    if (otherOwnerRow?.id !== "other-owner-upgrade") {
      throw new Error("NATIVE_RESTORE_OWNER_ISOLATION_FAILED");
    }
    passed.push("owner_isolation");

    const account = await db.getFirstAsync<{ account_name: string }>(
      "SELECT account_name FROM accounts WHERE owner_user_id = ? AND player_tag = ?",
      [TEST_OWNER_ID, TEST_PLAYER_TAG],
    );
    if (account?.account_name !== "Native Test Account") {
      throw new Error("NATIVE_RESTORE_ACCOUNT_METADATA_CHANGED");
    }
    passed.push("account_metadata_preserved");

    const violations = await db.getAllAsync<{ table: string }>(
      "PRAGMA foreign_key_check",
    );
    if (violations.length > 0) {
      throw new Error("NATIVE_RESTORE_FOREIGN_KEY_CHECK_FAILED");
    }
    passed.push("foreign_key_integrity");

    return passed;
  } finally {
    await db.closeAsync();
    await SQLite.deleteDatabaseAsync(databaseName);
  }
}
