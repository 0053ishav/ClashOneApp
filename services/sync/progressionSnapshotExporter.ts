import type * as SQLite from "expo-sqlite";

import { assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import type { PlayerTag } from "@/types/identity";
import type { Json } from "@/types/supabase";

import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

import {
  PROGRESSION_SNAPSHOT_FORMAT,
  PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";

type SnapshotRow = Record<string, Json>;
type SnapshotReadDatabase = Pick<SQLite.SQLiteDatabase, "getAllAsync" | "getFirstAsync">;

interface AccountExistsRow {
  player_tag: string;
}

interface ExportedProgressionSnapshot {
  readonly state: ProgressionSnapshotStateV1;
  readonly stateSchemaVersion: typeof PROGRESSION_SNAPSHOT_SCHEMA_VERSION;
  readonly clientUpdatedAt: string;
}

const ACCOUNT_EXISTS_SQL = `
  SELECT player_tag
  FROM accounts
  WHERE owner_user_id = ? AND player_tag = ?
  LIMIT 1
`;

async function readRows(
  db: SnapshotReadDatabase,
  sql: string,
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<readonly Json[]> {
  const rows = await db.getAllAsync<SnapshotRow>(sql, [ownerUserId, playerTag]);
  return rows;
}

async function readOptionalRow(
  db: SnapshotReadDatabase,
  sql: string,
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<Json | null> {
  const row = await db.getFirstAsync<SnapshotRow>(sql, [ownerUserId, playerTag]);
  return row ?? null;
}

/**
 * Read one village using a caller-owned SQLite read transaction. Owner backup
 * export reuses this mapper so every linked village is captured from the same
 * database snapshot.
 */
export async function exportProgressionSnapshotFromOwnerDatabase(
  db: SnapshotReadDatabase,
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<ProgressionSnapshotStateV1> {
    const account = await txn.getFirstAsync<AccountExistsRow>(ACCOUNT_EXISTS_SQL, [
      ownerUserId,
      playerTag,
    ]);
    if (!account) {
      assertAuthenticatedOwnerContext(ownerContext);
      throw new Error("SYNC_ACCOUNT_NOT_FOUND");
    }

    const [structureInstances, plannerPlans, plannerPlanItems, upgrades, entities,
      buildingProgress, magicItemInventory, activeMagicEffects,
      magicItemUsageEvents, importedBoosts, goldPassSettings,
      reEngagementBoostSettings] = await Promise.all([
      readRows(db, `
        SELECT id, village, data_id AS dataId, instance_number AS instanceNumber,
               current_level AS currentLevel, supercharge_level AS superchargeLevel,
               identity_confidence AS identityConfidence
        FROM structure_instances
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY village, data_id, instance_number, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, village, name, created_at_ms AS createdAtMs,
               updated_at_ms AS updatedAtMs, snapshot_at_ms AS snapshotAtMs
        FROM planner_plans
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY created_at_ms, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, plan_id AS planId, candidate_id AS candidateId,
               target_level AS targetLevel, lane_json AS laneJson,
               user_order AS userOrder, created_at_ms AS createdAtMs,
               updated_at_ms AS updatedAtMs,
               structure_instance_id AS structureInstanceId
        FROM planner_plan_items
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY plan_id, user_order, created_at_ms, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, village, data_id AS dataId, entity, type,
               sub_type AS subType, upgrade_type AS upgradeType,
               builder_type AS builderType, builder_slot AS builderSlot,
               lab_slot AS labSlot, current_level AS currentLevel,
               next_level AS nextLevel, start_time AS startTime,
               duration_minutes AS durationMinutes,
               finish_timestamp AS finishTimestamp,
               is_completed AS isCompleted, source, is_crafted AS isCrafted,
               module_id AS moduleId, has_helper AS hasHelper,
               recurrent_helper AS recurrentHelper,
               helper_applied_seconds AS helperAppliedSeconds,
               crafted_module_levels AS craftedModuleLevels,
               upgrade_kind AS upgradeKind,
               current_supercharge_level AS currentSuperchargeLevel,
               next_supercharge_level AS nextSuperchargeLevel,
               structure_instance_id AS structureInstanceId
        FROM upgrades
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY start_time, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, data_id AS dataId, type, level, cooldown, is_active AS isActive
        FROM entities
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY type, data_id, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, village, data_id AS dataId, normal_level AS normalLevel,
               building_count AS buildingCount,
               supercharge_level AS superchargeLevel
        FROM building_progress
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY village, data_id, normal_level, supercharge_level, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT item_id AS itemId, quantity
        FROM magic_item_inventory
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY item_id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT id, item_id AS itemId, started_at AS startedAt,
               expires_at AS expiresAt, village
        FROM active_magic_effects
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY started_at, id
      `, ownerUserId, playerTag),
      readRows(db, `
        SELECT event_id AS eventId, item_id AS itemId,
               item_type AS itemType, quantity, used_at AS usedAt, source
        FROM magic_item_usage_events
        WHERE owner_user_id = ? AND account_player_tag = ?
        ORDER BY used_at, event_id
      `, ownerUserId, playerTag),
      readOptionalRow(db, `
        SELECT builder_boost_seconds AS builderBoostSeconds,
               lab_boost_seconds AS labBoostSeconds,
               clocktower_boost_seconds AS clocktowerBoostSeconds,
               exported_at AS exportedAt
        FROM imported_boosts
        WHERE owner_user_id = ? AND account_player_tag = ?
        LIMIT 1
      `, ownerUserId, playerTag),
      readOptionalRow(db, `
        SELECT builder_boost_percent AS builderBoostPercent,
               research_boost_percent AS researchBoostPercent
        FROM gold_pass_settings
        WHERE owner_user_id = ? AND account_player_tag = ?
        LIMIT 1
      `, ownerUserId, playerTag),
      readOptionalRow(db, `
        SELECT builder_boost_percent AS builderBoostPercent,
               builder_boost_expires_at AS builderBoostExpiresAt,
               research_boost_percent AS researchBoostPercent,
               research_boost_expires_at AS researchBoostExpiresAt
        FROM re_engagement_boost_settings
        WHERE owner_user_id = ? AND account_player_tag = ?
        LIMIT 1
      `, ownerUserId, playerTag),
    ]);

    const snapshotState: ProgressionSnapshotStateV1 = {
      format: PROGRESSION_SNAPSHOT_FORMAT,
      structureInstances,
      plannerPlans,
      plannerPlanItems,
      upgrades,
      entities,
      buildingProgress,
      magicItemInventory,
      activeMagicEffects,
      magicItemUsageEvents,
      importedBoosts,
      goldPassSettings,
      reEngagementBoostSettings,
    };
    assertProgressionSnapshotStateV1(snapshotState);
    return snapshotState;
}
/**
 * Capture the portable progression aggregate for one authenticated owner and
 * Clash of Clans player tag. This is a read-only local export: it never writes
 * to Supabase and never includes the Clerk owner ID in the payload.
 */
export async function exportLocalProgressionSnapshot(
  playerTag: PlayerTag,
): Promise<ExportedProgressionSnapshot> {
  if (!playerTag.trim()) {
    throw new Error("INVALID_ACCOUNT_TAG");
  }

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();

  let state: ProgressionSnapshotStateV1 | undefined;

  // A complete aggregate must come from one SQLite read snapshot. The same
  // mapper is used by owner export to capture every village within one txn.
  await db.withExclusiveTransactionAsync(async (txn) => {
    state = await exportProgressionSnapshotFromOwnerDatabase(
      txn,
      ownerUserId,
      playerTag,
    );
    assertAuthenticatedOwnerContext(ownerContext);
  });

  assertAuthenticatedOwnerContext(ownerContext);
  if (!state) {
    throw new Error("PROGRESSION_SNAPSHOT_EXPORT_DID_NOT_COMPLETE");
  }

  return {
    state,
    stateSchemaVersion: PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
    clientUpdatedAt: new Date().toISOString(),
  };
}
