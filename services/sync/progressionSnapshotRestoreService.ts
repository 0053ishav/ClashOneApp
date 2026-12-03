import type * as SQLite from "expo-sqlite";

import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  getProgressionSnapshot,
  ProgressionSnapshotConflictError,
} from "@/services/supabase/progressionSnapshotRepository";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import type { PlayerTag } from "@/types/identity";
import {
  PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";
import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

type SqliteScalar = string | number | null;
type FieldKind = "string" | "number" | "nullableString" | "nullableNumber";

interface RowSchema {
  readonly table: string;
  readonly fields: Readonly<Record<string, FieldKind>>;
}

const ROW_SCHEMAS = {
  structureInstances: {
    table: "structure_instances",
    fields: {
      id: "string",
      village: "string",
      dataId: "number",
      instanceNumber: "number",
      currentLevel: "number",
      superchargeLevel: "number",
      identityConfidence: "string",
    },
  },
  plannerPlans: {
    table: "planner_plans",
    fields: {
      id: "string",
      village: "string",
      name: "string",
      createdAtMs: "number",
      updatedAtMs: "number",
      snapshotAtMs: "nullableNumber",
    },
  },
  plannerPlanItems: {
    table: "planner_plan_items",
    fields: {
      id: "string",
      planId: "string",
      candidateId: "string",
      targetLevel: "number",
      laneJson: "string",
      userOrder: "number",
      createdAtMs: "number",
      updatedAtMs: "number",
      structureInstanceId: "nullableString",
    },
  },
  upgrades: {
    table: "upgrades",
    fields: {
      id: "string",
      village: "nullableString",
      dataId: "nullableNumber",
      entity: "nullableString",
      type: "nullableString",
      subType: "nullableString",
      upgradeType: "nullableString",
      builderType: "nullableString",
      builderSlot: "nullableString",
      labSlot: "nullableString",
      currentLevel: "nullableNumber",
      nextLevel: "nullableNumber",
      startTime: "nullableNumber",
      durationMinutes: "nullableNumber",
      finishTimestamp: "nullableNumber",
      isCompleted: "number",
      source: "nullableString",
      isCrafted: "number",
      moduleId: "nullableNumber",
      hasHelper: "number",
      recurrentHelper: "number",
      helperAppliedSeconds: "number",
      craftedModuleLevels: "nullableString",
      upgradeKind: "nullableString",
      currentSuperchargeLevel: "nullableNumber",
      nextSuperchargeLevel: "nullableNumber",
      structureInstanceId: "nullableString",
    },
  },
  entities: {
    table: "entities",
    fields: {
      id: "string",
      dataId: "nullableNumber",
      type: "nullableString",
      level: "nullableNumber",
      cooldown: "nullableNumber",
      isActive: "number",
    },
  },
  buildingProgress: {
    table: "building_progress",
    fields: {
      id: "string",
      village: "string",
      dataId: "number",
      normalLevel: "number",
      buildingCount: "number",
      superchargeLevel: "number",
    },
  },
  magicItemInventory: {
    table: "magic_item_inventory",
    fields: {
      itemId: "string",
      quantity: "number",
    },
  },
  activeMagicEffects: {
    table: "active_magic_effects",
    fields: {
      id: "string",
      itemId: "string",
      startedAt: "number",
      expiresAt: "nullableNumber",
      village: "nullableString",
    },
  },
  magicItemUsageEvents: {
    table: "magic_item_usage_events",
    fields: {
      eventId: "string",
      itemId: "string",
      itemType: "string",
      quantity: "number",
      usedAt: "number",
      source: "string",
    },
  },
} satisfies Record<string, RowSchema>;

const SINGLETON_SCHEMAS = {
  importedBoosts: {
    table: "imported_boosts",
    fields: {
      builderBoostSeconds: "number",
      labBoostSeconds: "number",
      clocktowerBoostSeconds: "number",
      exportedAt: "number",
    },
  },
  goldPassSettings: {
    table: "gold_pass_settings",
    fields: {
      builderBoostPercent: "number",
      researchBoostPercent: "number",
    },
  },
  reEngagementBoostSettings: {
    table: "re_engagement_boost_settings",
    fields: {
      builderBoostPercent: "number",
      builderBoostExpiresAt: "nullableNumber",
      researchBoostPercent: "number",
      researchBoostExpiresAt: "nullableNumber",
    },
  },
} satisfies Record<string, RowSchema>;

const COLLECTION_KEYS = Object.keys(ROW_SCHEMAS) as Array<
  keyof typeof ROW_SCHEMAS
>;
const SINGLETON_KEYS = Object.keys(SINGLETON_SCHEMAS) as Array<
  keyof typeof SINGLETON_SCHEMAS
>;

const LOCAL_ACCOUNT_SQL = `
  SELECT player_tag
  FROM accounts
  WHERE owner_user_id = ? AND player_tag = ?
  LIMIT 1
`;

const LOCAL_PROGRESSION_EXISTS_SQL = `
  SELECT CASE WHEN
    EXISTS (SELECT 1 FROM structure_instances WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM planner_plans WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM planner_plan_items WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM entities WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM building_progress WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM magic_item_inventory WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM magic_item_usage_events WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM imported_boosts WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM gold_pass_settings WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM re_engagement_boost_settings WHERE owner_user_id = ? AND account_player_tag = ?)
  THEN 1 ELSE 0 END AS has_progression
`;

export type ProgressionRestoreConfirmation =
  | "restore_into_empty_local_account"
  | "replace_existing_local_progression";

export interface RestoreCloudProgressionInput {
  readonly client: ClashOneSupabaseClient;
  readonly playerTag: PlayerTag;
  readonly expectedCloudRevision: number;
  readonly confirmation: ProgressionRestoreConfirmation;
  readonly state: ProgressionSnapshotStateV1;
}

export interface RestoreCloudProgressionResult {
  readonly playerTag: PlayerTag;
  readonly restoredRevision: number;
  readonly restoredAt: string;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (isPlainRecord(value)) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validateRow(
  value: unknown,
  schema: RowSchema,
  collection: string,
): Record<string, SqliteScalar> {
  if (!isPlainRecord(value)) {
    throw new Error(`INVALID_RESTORE_ROW:${collection}`);
  }

  const expectedKeys = Object.keys(schema.fields).sort();
  const actualKeys = Object.keys(value).sort();
  if (
    expectedKeys.length !== actualKeys.length ||
    expectedKeys.some((key, index) => key !== actualKeys[index])
  ) {
    throw new Error(`INVALID_RESTORE_ROW_FIELDS:${collection}`);
  }

  const row: Record<string, SqliteScalar> = {};
  for (const [field, kind] of Object.entries(schema.fields)) {
    const fieldValue = value[field];
    const valid =
      kind === "string"
        ? typeof fieldValue === "string"
        : kind === "number"
          ? typeof fieldValue === "number" && Number.isSafeInteger(fieldValue)
          : kind === "nullableString"
            ? fieldValue === null || typeof fieldValue === "string"
            : fieldValue === null ||
              (typeof fieldValue === "number" &&
                Number.isSafeInteger(fieldValue));

    if (!valid) {
      throw new Error(`INVALID_RESTORE_ROW_VALUE:${collection}:${field}`);
    }
    if (
      (field === "isCompleted" ||
        field === "isCrafted" ||
        field === "hasHelper" ||
        field === "recurrentHelper" ||
        field === "isActive") &&
      fieldValue !== 0 &&
      fieldValue !== 1
    ) {
      throw new Error(`INVALID_RESTORE_BOOLEAN:${collection}:${field}`);
    }
    row[field] = fieldValue as SqliteScalar;
  }
  return row;
}

function validateAndMapState(
  state: ProgressionSnapshotStateV1,
): {
  collections: Record<string, Array<Record<string, SqliteScalar>>>;
  singletons: Record<string, Record<string, SqliteScalar> | null>;
} {
  assertProgressionSnapshotStateV1(state);

  const collections: Record<
    string,
    Array<Record<string, SqliteScalar>>
  > = {};
  for (const key of COLLECTION_KEYS) {
    const schema = ROW_SCHEMAS[key];
    const rows = state[key] as readonly unknown[];
    collections[key] = rows.map((row) => validateRow(row, schema, key));
  }

  const singletons: Record<string, Record<string, SqliteScalar> | null> = {};
  for (const key of SINGLETON_KEYS) {
    const schema = SINGLETON_SCHEMAS[key];
    const value = state[key] as unknown;
    singletons[key] =
      value === null ? null : validateRow(value, schema, key);
  }

  return { collections, singletons };
}

async function readLocalPresence(
  db: SQLite.SQLiteDatabase,
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<"empty" | "non_empty"> {
  const parameters = Array.from({ length: 12 }, () => [
    ownerUserId,
    playerTag,
  ]).flat();
  const row = await db.getFirstAsync<{ has_progression: number }>(
    LOCAL_PROGRESSION_EXISTS_SQL,
    parameters,
  );
  return row?.has_progression === 1 ? "non_empty" : "empty";
}

async function insertRows(
  db: SQLite.SQLiteDatabase,
  schema: RowSchema,
  rows: readonly Record<string, SqliteScalar>[],
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<void> {
  const fields = Object.keys(schema.fields);
  if (rows.length === 0) return;
  const columns = ["owner_user_id", "account_player_tag", ...fields];
  const placeholders = columns.map(() => "?").join(", ");
  const sql = `INSERT INTO ${schema.table} (${columns.join(", ")}) VALUES (${placeholders})`;

  for (const row of rows) {
    await db.runAsync(sql, [
      ownerUserId,
      playerTag,
      ...fields.map((field) => row[field]),
    ]);
  }
}

async function replaceSnapshotRows(
  db: SQLite.SQLiteDatabase,
  ownerUserId: string,
  playerTag: PlayerTag,
  mapped: ReturnType<typeof validateAndMapState>,
): Promise<void> {
  // Child rows are removed before their parents. Account metadata is preserved.
  const deleteOrder = [
    "planner_plan_items",
    "planner_plans",
    "upgrades",
    "entities",
    "structure_instances",
    "building_progress",
    "active_magic_effects",
    "magic_item_usage_events",
    "magic_item_inventory",
    "imported_boosts",
    "gold_pass_settings",
    "re_engagement_boost_settings",
  ];

  for (const table of deleteOrder) {
    await db.runAsync(
      `DELETE FROM ${table} WHERE owner_user_id = ? AND account_player_tag = ?`,
      [ownerUserId, playerTag],
    );
  }

  // Parents precede children to satisfy planner_plan_items' composite FK.
  for (const key of COLLECTION_KEYS) {
    await insertRows(
      db,
      ROW_SCHEMAS[key],
      mapped.collections[key] ?? [],
      ownerUserId,
      playerTag,
    );
  }

  for (const key of SINGLETON_KEYS) {
    const schema = SINGLETON_SCHEMAS[key];
    const row = mapped.singletons[key];
    if (row) {
      await insertRows(db, schema, [row], ownerUserId, playerTag);
    }
  }
}

/**
 * Applies a previously inspected and explicitly confirmed cloud snapshot.
 * The caller must pass the revision and confirmation shown to the user.
 * This service rechecks both before replacing any local progression rows.
 */
export async function restoreCloudProgressionSnapshot(
  input: RestoreCloudProgressionInput,
): Promise<RestoreCloudProgressionResult> {
  if (!Number.isSafeInteger(input.expectedCloudRevision) ||
      input.expectedCloudRevision <= 0) {
    throw new Error("INVALID_RESTORE_CLOUD_REVISION");
  }

  const mapped = validateAndMapState(input.state);
  const ownerContext = captureAuthenticatedOwnerContext();
  const { ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  assertAuthenticatedOwnerContext(ownerContext);

  const cloud = await getProgressionSnapshot(input.client, input.playerTag);
  assertAuthenticatedOwnerContext(ownerContext);
  if (!cloud) {
    throw new ProgressionSnapshotConflictError(
      input.expectedCloudRevision,
      null,
    );
  }
  if (cloud.revision !== input.expectedCloudRevision) {
    throw new ProgressionSnapshotConflictError(
      input.expectedCloudRevision,
      cloud.revision,
    );
  }
  if (cloud.state_schema_version !== PROGRESSION_SNAPSHOT_SCHEMA_VERSION) {
    throw new Error("UNSUPPORTED_PROGRESSION_SNAPSHOT_SCHEMA");
  }
  assertProgressionSnapshotStateV1(cloud.state);
  if (stableJson(cloud.state) !== stableJson(input.state)) {
    throw new Error("RESTORE_CANDIDATE_CHANGED");
  }

  const account = await db.getFirstAsync<{ player_tag: string }>(
    LOCAL_ACCOUNT_SQL,
    [ownerUserId, input.playerTag],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  if (!account) {
    throw new Error("RESTORE_LOCAL_ACCOUNT_MISSING");
  }

  await db.execAsync("BEGIN IMMEDIATE");
  try {
    assertAuthenticatedOwnerContext(ownerContext);
    const currentPresence = await readLocalPresence(
      db,
      ownerUserId,
      input.playerTag,
    );
    const expectedPresence =
      input.confirmation === "restore_into_empty_local_account"
        ? "empty"
        : "non_empty";

    if (currentPresence !== expectedPresence) {
      throw new Error("RESTORE_LOCAL_STATE_CHANGED_RECONFIRMATION_REQUIRED");
    }

    const currentAccount = await db.getFirstAsync<{ player_tag: string }>(
      LOCAL_ACCOUNT_SQL,
      [ownerUserId, input.playerTag],
    );
    if (!currentAccount) {
      throw new Error("RESTORE_LOCAL_ACCOUNT_MISSING");
    }

    await replaceSnapshotRows(db, ownerUserId, input.playerTag, mapped);
    assertAuthenticatedOwnerContext(ownerContext);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }

  assertAuthenticatedOwnerContext(ownerContext);
  return {
    playerTag: input.playerTag,
    restoredRevision: cloud.revision,
    restoredAt: new Date().toISOString(),
  };
}
