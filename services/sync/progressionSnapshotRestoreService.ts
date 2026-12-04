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

// Snapshot fields are intentionally camelCase; SQLite columns are snake_case.
// Keep this mapping explicit so restore never assumes the wire format matches SQL.
const ROW_COLUMNS: Record<keyof typeof ROW_SCHEMAS, Readonly<Record<string, string>>> = {
  structureInstances: {
    id: "id", village: "village", dataId: "data_id",
    instanceNumber: "instance_number", currentLevel: "current_level",
    superchargeLevel: "supercharge_level", identityConfidence: "identity_confidence",
  },
  plannerPlans: {
    id: "id", village: "village", name: "name", createdAtMs: "created_at_ms",
    updatedAtMs: "updated_at_ms", snapshotAtMs: "snapshot_at_ms",
  },
  plannerPlanItems: {
    id: "id", planId: "plan_id", candidateId: "candidate_id",
    targetLevel: "target_level", laneJson: "lane_json", userOrder: "user_order",
    createdAtMs: "created_at_ms", updatedAtMs: "updated_at_ms",
    structureInstanceId: "structure_instance_id",
  },
  upgrades: {
    id: "id", village: "village", dataId: "data_id", entity: "entity", type: "type",
    subType: "sub_type", upgradeType: "upgrade_type", builderType: "builder_type",
    builderSlot: "builder_slot", labSlot: "lab_slot", currentLevel: "current_level",
    nextLevel: "next_level", startTime: "start_time",
    durationMinutes: "duration_minutes", finishTimestamp: "finish_timestamp",
    isCompleted: "is_completed", source: "source", isCrafted: "is_crafted",
    moduleId: "module_id", hasHelper: "has_helper",
    recurrentHelper: "recurrent_helper", helperAppliedSeconds: "helper_applied_seconds",
    craftedModuleLevels: "crafted_module_levels", upgradeKind: "upgrade_kind",
    currentSuperchargeLevel: "current_supercharge_level",
    nextSuperchargeLevel: "next_supercharge_level",
    structureInstanceId: "structure_instance_id",
  },
  entities: {
    id: "id", dataId: "data_id", type: "type", level: "level",
    cooldown: "cooldown", isActive: "is_active",
  },
  buildingProgress: {
    id: "id", village: "village", dataId: "data_id",
    normalLevel: "normal_level", buildingCount: "building_count",
    superchargeLevel: "supercharge_level",
  },
  magicItemInventory: { itemId: "item_id", quantity: "quantity" },
  activeMagicEffects: {
    id: "id", itemId: "item_id", startedAt: "started_at",
    expiresAt: "expires_at", village: "village",
  },
  magicItemUsageEvents: {
    eventId: "event_id", itemId: "item_id", itemType: "item_type",
    quantity: "quantity", usedAt: "used_at", source: "source",
  },
};

const SINGLETON_COLUMNS: Record<keyof typeof SINGLETON_SCHEMAS, Readonly<Record<string, string>>> = {
  importedBoosts: {
    builderBoostSeconds: "builder_boost_seconds",
    labBoostSeconds: "lab_boost_seconds",
    clocktowerBoostSeconds: "clocktower_boost_seconds",
    exportedAt: "exported_at",
  },
  goldPassSettings: {
    builderBoostPercent: "builder_boost_percent",
    researchBoostPercent: "research_boost_percent",
  },
  reEngagementBoostSettings: {
    builderBoostPercent: "builder_boost_percent",
    builderBoostExpiresAt: "builder_boost_expires_at",
    researchBoostPercent: "research_boost_percent",
    researchBoostExpiresAt: "research_boost_expires_at",
  },
};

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

/** Internal validated mapper used by the native restore integration harness. */
export function validateAndMapState(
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

export async function readLocalProgressionPresenceInDatabase(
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
  columnNames: Readonly<Record<string, string>>,
  ownerUserId: string,
  playerTag: PlayerTag,
): Promise<void> {
  const fields = Object.keys(schema.fields);
  if (rows.length === 0) return;
  const columns = [
    "owner_user_id",
    "account_player_tag",
    ...fields.map((field) => {
      const column = columnNames[field];
      if (!column) throw new Error(`RESTORE_SQLITE_COLUMN_MAPPING_MISSING:${schema.table}:${field}`);
      return column;
    }),
  ];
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
      ROW_COLUMNS[key],
      ownerUserId,
      playerTag,
    );
  }

  for (const key of SINGLETON_KEYS) {
    const schema = SINGLETON_SCHEMAS[key];
    const row = mapped.singletons[key];
    if (row) {
      await insertRows(
        db,
        schema,
        [row],
        SINGLETON_COLUMNS[key],
        ownerUserId,
        playerTag,
      );
    }
  }
}

/**
 * Internal transaction boundary shared by the authenticated restore service
 * and the development-only native SQLite integration harness.
 *
 * Keep this out of public barrels. Production callers must use
 * restoreCloudProgressionSnapshot so owner identity, cloud revision, and
 * confirmation are revalidated before this transaction is reached.
 */
export interface InternalProgressionRestoreTransactionInput {
  readonly db: SQLite.SQLiteDatabase;
  readonly ownerUserId: string;
  readonly playerTag: PlayerTag;
  readonly mapped: ReturnType<typeof validateAndMapState>;
  readonly expectedPresence: "empty" | "non_empty";
  readonly cloudRevision?: number;
  readonly assertOwnerContext: () => void;
}

export async function applyProgressionSnapshotRestoreInTransaction(
  input: InternalProgressionRestoreTransactionInput,
): Promise<void> {
  input.assertOwnerContext();

  const currentAccount = await input.db.getFirstAsync<{ player_tag: string }>(
    LOCAL_ACCOUNT_SQL,
    [input.ownerUserId, input.playerTag],
  );
  if (!currentAccount) {
    throw new Error("RESTORE_LOCAL_ACCOUNT_MISSING");
  }

  const currentPresence = await readLocalProgressionPresenceInDatabase(
    input.db,
    input.ownerUserId,
    input.playerTag,
  );
  if (currentPresence !== input.expectedPresence) {
    throw new Error("RESTORE_LOCAL_STATE_CHANGED_RECONFIRMATION_REQUIRED");
  }

  await replaceSnapshotRows(
    input.db,
    input.ownerUserId,
    input.playerTag,
    input.mapped,
  );

  // Restore writes fire the same dirty triggers as user edits. In the same
  // transaction, record the restored cloud revision and consume that generation
  // so the coordinator does not immediately upload the snapshot back to itself.
  if (input.cloudRevision !== undefined) {
    await input.db.runAsync(
      `INSERT INTO progression_sync_state (
         owner_user_id, player_tag, generation, synced_generation,
         dirty_at_ms, last_synced_at_ms, cloud_revision, retry_count
       )
       VALUES (?, ?, 1, 1, NULL, ?, ?, 0)
       ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
         synced_generation = progression_sync_state.generation,
         dirty_at_ms = NULL,
         last_synced_at_ms = excluded.last_synced_at_ms,
         cloud_revision = excluded.cloud_revision,
         retry_count = 0,
         retry_at_ms = NULL,
         error_code = NULL,
         conflict_revision = NULL,
         restore_deferred = 0`,
      [input.ownerUserId, input.playerTag, Date.now(), input.cloudRevision],
    );
  }

  const foreignKeyViolations = await input.db.getAllAsync<{
    table: string;
    rowid: number | null;
    parent: string;
    fkid: number;
  }>("PRAGMA foreign_key_check");
  if (foreignKeyViolations.length > 0) {
    throw new Error(
      `RESTORE_FOREIGN_KEY_VIOLATION:${foreignKeyViolations
        .map((violation) => `${violation.table}:${violation.parent}:${violation.fkid}`)
        .join(",")}`,
    );
  }

  input.assertOwnerContext();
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

  if (
    input.confirmation !== "restore_into_empty_local_account" &&
    input.confirmation !== "replace_existing_local_progression"
  ) {
    throw new Error("INVALID_RESTORE_CONFIRMATION");
  }

  const mapped = validateAndMapState(input.state);
  // Capture the exact candidate before the first await. The caller may hold a
  // mutable object; later mutation must never change what this operation
  // considers confirmed or what it writes.
  const candidateSnapshotJson = stableJson(input.state);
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
  if (stableJson(cloud.state) !== candidateSnapshotJson) {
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

  // Expo's exclusive transaction uses a separate connection. Every query
  // inside the callback must use txn; the SDK owns COMMIT/ROLLBACK. That
  // connection does not inherit PRAGMA foreign_keys from getDB(), so perform
  // an explicit foreign_key_check before the SDK commits the replacement.
  const expectedPresence =
    input.confirmation === "restore_into_empty_local_account"
      ? "empty"
      : "non_empty";

  await db.withExclusiveTransactionAsync(async (txn) => {
    await applyProgressionSnapshotRestoreInTransaction({
      db: txn,
      ownerUserId,
      playerTag: input.playerTag,
      mapped,
      expectedPresence,
      cloudRevision: cloud.revision,
      assertOwnerContext: () =>
        assertAuthenticatedOwnerContext(ownerContext),
    });
  });

  assertAuthenticatedOwnerContext(ownerContext);
  return {
    playerTag: input.playerTag,
    restoredRevision: cloud.revision,
    restoredAt: new Date().toISOString(),
  };
}
