import type * as SQLite from "expo-sqlite";

export const LEGACY_UNCLAIMED_OWNER_ID = "__legacy_unclaimed__";

const PRIVATE_TABLES = [
  "accounts",
  "structure_instances",
  "planner_plans",
  "planner_plan_items",
  "upgrades",
  "entities",
  "magic_item_inventory",
  "active_magic_effects",
  "imported_boosts",
  "gold_pass_settings",
  "re_engagement_boost_settings",
  "building_progress",
  "magic_item_usage_events",
] as const;

type PrivateTableName = (typeof PRIVATE_TABLES)[number];

interface RowCount {
  count: number;
}

interface ForeignKeyViolation {
  table: string;
  rowid: number | null;
  parent: string;
  fkid: number;
}

async function getRowCounts(
  db: SQLite.SQLiteDatabase,
): Promise<Record<PrivateTableName, number>> {
  const counts: Record<PrivateTableName, number> = {
    accounts: 0,
    structure_instances: 0,
    planner_plans: 0,
    planner_plan_items: 0,
    upgrades: 0,
    entities: 0,
    magic_item_inventory: 0,
    active_magic_effects: 0,
    imported_boosts: 0,
    gold_pass_settings: 0,
    re_engagement_boost_settings: 0,
    building_progress: 0,
    magic_item_usage_events: 0,
  };

  for (const table of PRIVATE_TABLES) {
    const result = await db.getFirstAsync<RowCount>(
      `SELECT COUNT(*) AS count FROM ${table}`,
    );
    if (!result) {
      throw new Error(`V14_ROW_COUNT_UNAVAILABLE:${table}`);
    }
    counts[table] = result.count;
  }

  return counts;
}

async function assertNoForeignKeyViolations(
  db: SQLite.SQLiteDatabase,
  phase: "before" | "after" | "after_commit",
): Promise<void> {
  const violations = await db.getAllAsync<ForeignKeyViolation>(
    "PRAGMA foreign_key_check",
  );

  if (violations.length > 0) {
    const first = violations[0];
    throw new Error(
      `V14_FOREIGN_KEY_VIOLATION:${phase}:${first.table}:${first.parent}`,
    );
  }
}

const CREATE_OWNER_AWARE_TABLES = `
  CREATE TABLE accounts_v14 (
    owner_user_id TEXT NOT NULL,
    player_tag TEXT NOT NULL,
    account_name TEXT NOT NULL,
    display_color TEXT NOT NULL,
    townhall_level INTEGER,
    builder_count INTEGER DEFAULT 1,
    last_updated INTEGER,
    notifications_enabled INTEGER DEFAULT 1,
    builder_base_builder_count INTEGER DEFAULT 1,
    PRIMARY KEY (owner_user_id, player_tag)
  );

  CREATE TABLE structure_instances_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT 'home' CHECK (village = 'home'),
    data_id INTEGER NOT NULL,
    instance_number INTEGER NOT NULL,
    current_level INTEGER NOT NULL,
    supercharge_level INTEGER NOT NULL DEFAULT 0,
    identity_confidence TEXT NOT NULL DEFAULT 'stable'
      CHECK (identity_confidence IN ('stable', 'ambiguous')),
    PRIMARY KEY (owner_user_id, id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE planner_plans_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT 'home' CHECK (village = 'home'),
    name TEXT NOT NULL DEFAULT 'Upgrade Plan',
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    snapshot_at_ms INTEGER,
    PRIMARY KEY (owner_user_id, id),
    UNIQUE (owner_user_id, id, account_player_tag),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE planner_plan_items_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    candidate_id TEXT NOT NULL,
    target_level INTEGER NOT NULL CHECK (target_level > 0),
    lane_json TEXT NOT NULL,
    user_order INTEGER NOT NULL,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    structure_instance_id TEXT,
    PRIMARY KEY (owner_user_id, plan_id, id),
    FOREIGN KEY (owner_user_id, plan_id, account_player_tag)
      REFERENCES planner_plans_v14(owner_user_id, id, account_player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE upgrades_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    data_id INTEGER,
    entity TEXT,
    type TEXT,
    sub_type TEXT,
    upgrade_type TEXT,
    builder_type TEXT,
    builder_slot TEXT,
    lab_slot TEXT,
    current_level INTEGER,
    next_level INTEGER,
    start_time INTEGER,
    duration_minutes INTEGER,
    finish_timestamp INTEGER,
    is_completed INTEGER DEFAULT 0,
    source TEXT,
    is_crafted INTEGER DEFAULT 0,
    module_id INTEGER,
    has_helper INTEGER DEFAULT 0,
    recurrent_helper INTEGER DEFAULT 0,
    helper_applied_seconds INTEGER DEFAULT 0,
    village TEXT DEFAULT 'home',
    crafted_module_levels TEXT,
    upgrade_kind TEXT DEFAULT 'NORMAL',
    current_supercharge_level INTEGER,
    next_supercharge_level INTEGER,
    structure_instance_id TEXT,
    PRIMARY KEY (owner_user_id, id),
    UNIQUE (owner_user_id, account_player_tag, id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE entities_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    data_id INTEGER,
    type TEXT,
    level INTEGER,
    cooldown INTEGER,
    is_active INTEGER DEFAULT 1,
    PRIMARY KEY (owner_user_id, id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE magic_item_inventory_v14 (
    owner_user_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    item_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_user_id, account_player_tag, item_id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE active_magic_effects_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    item_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    expires_at INTEGER,
    village TEXT,
    PRIMARY KEY (owner_user_id, id),
    UNIQUE (owner_user_id, account_player_tag, id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE imported_boosts_v14 (
    owner_user_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    builder_boost_seconds INTEGER NOT NULL DEFAULT 0,
    lab_boost_seconds INTEGER NOT NULL DEFAULT 0,
    clocktower_boost_seconds INTEGER NOT NULL DEFAULT 0,
    exported_at INTEGER NOT NULL,
    PRIMARY KEY (owner_user_id, account_player_tag),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE gold_pass_settings_v14 (
    owner_user_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    builder_boost_percent INTEGER NOT NULL DEFAULT 0
      CHECK (builder_boost_percent IN (0, 10, 15, 20)),
    research_boost_percent INTEGER NOT NULL DEFAULT 0
      CHECK (research_boost_percent IN (0, 10, 15, 20)),
    PRIMARY KEY (owner_user_id, account_player_tag),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE re_engagement_boost_settings_v14 (
    owner_user_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    builder_boost_percent INTEGER NOT NULL DEFAULT 0
      CHECK (builder_boost_percent BETWEEN 0 AND 100),
    builder_boost_expires_at INTEGER,
    research_boost_percent INTEGER NOT NULL DEFAULT 0
      CHECK (research_boost_percent BETWEEN 0 AND 100),
    research_boost_expires_at INTEGER,
    PRIMARY KEY (owner_user_id, account_player_tag),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE building_progress_v14 (
    owner_user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT 'home',
    data_id INTEGER NOT NULL,
    normal_level INTEGER NOT NULL,
    building_count INTEGER NOT NULL DEFAULT 1,
    supercharge_level INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_user_id, id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );

  CREATE TABLE magic_item_usage_events_v14 (
    owner_user_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    account_player_tag TEXT NOT NULL,
    item_id TEXT NOT NULL,
    item_type TEXT NOT NULL DEFAULT 'unknown',
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    used_at INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    PRIMARY KEY (owner_user_id, event_id),
    FOREIGN KEY (owner_user_id, account_player_tag)
      REFERENCES accounts_v14(owner_user_id, player_tag)
      ON DELETE CASCADE
  );
`;

const COPY_LEGACY_ROWS = `
  INSERT INTO accounts_v14 (
    owner_user_id, player_tag, account_name, display_color, townhall_level,
    builder_count, last_updated, notifications_enabled, builder_base_builder_count
  )
  SELECT
    '${LEGACY_UNCLAIMED_OWNER_ID}', player_tag, account_name, display_color,
    townhall_level, builder_count, last_updated, notifications_enabled,
    builder_base_builder_count
  FROM accounts;

  INSERT INTO structure_instances_v14 (
    owner_user_id, id, account_player_tag, village, data_id,
    instance_number, current_level, supercharge_level, identity_confidence
  )
  SELECT
    '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, village, data_id,
    instance_number, current_level, supercharge_level, identity_confidence
  FROM structure_instances;

  INSERT INTO planner_plans_v14 (
    owner_user_id, id, account_player_tag, village, name,
    created_at_ms, updated_at_ms, snapshot_at_ms
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, village,
    name, created_at_ms, updated_at_ms, snapshot_at_ms
  FROM planner_plans;

  INSERT INTO planner_plan_items_v14 (
    owner_user_id, id, plan_id, account_player_tag, candidate_id,
    target_level, lane_json, user_order, created_at_ms, updated_at_ms,
    structure_instance_id
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', id, plan_id, account_player_tag,
    candidate_id, target_level, lane_json, user_order, created_at_ms,
    updated_at_ms, structure_instance_id
  FROM planner_plan_items;

  INSERT INTO upgrades_v14 (
    owner_user_id, id, account_player_tag, data_id, entity, type, sub_type,
    upgrade_type, builder_type, builder_slot, lab_slot, current_level, next_level,
    start_time, duration_minutes, finish_timestamp, is_completed, source,
    is_crafted, module_id, has_helper, recurrent_helper, helper_applied_seconds,
    village, crafted_module_levels, upgrade_kind, current_supercharge_level,
    next_supercharge_level, structure_instance_id
  )
  SELECT
    '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, data_id, entity,
    type, sub_type, upgrade_type, builder_type, builder_slot, lab_slot,
    current_level, next_level, start_time, duration_minutes, finish_timestamp,
    is_completed, source, is_crafted, module_id, has_helper, recurrent_helper,
    helper_applied_seconds, village, crafted_module_levels, upgrade_kind,
    current_supercharge_level, next_supercharge_level, __UPGRADE_STRUCTURE_INSTANCE_ID__
  FROM upgrades;

  INSERT INTO entities_v14 (
    owner_user_id, id, account_player_tag, data_id, type, level, cooldown, is_active
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, data_id, type,
    level, cooldown, is_active
  FROM entities;

  INSERT INTO magic_item_inventory_v14 (
    owner_user_id, account_player_tag, item_id, quantity
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', account_player_tag, item_id, quantity
  FROM magic_item_inventory;

  INSERT INTO active_magic_effects_v14 (
    owner_user_id, id, account_player_tag, item_id, started_at, expires_at, village
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, item_id,
    started_at, expires_at, village
  FROM active_magic_effects;

  INSERT INTO imported_boosts_v14 (
    owner_user_id, account_player_tag, builder_boost_seconds, lab_boost_seconds,
    clocktower_boost_seconds, exported_at
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', account_player_tag, builder_boost_seconds,
    lab_boost_seconds, clocktower_boost_seconds, exported_at
  FROM imported_boosts;

  INSERT INTO gold_pass_settings_v14 (
    owner_user_id, account_player_tag, builder_boost_percent, research_boost_percent
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', account_player_tag, builder_boost_percent,
    research_boost_percent
  FROM gold_pass_settings;

  INSERT INTO re_engagement_boost_settings_v14 (
    owner_user_id, account_player_tag, builder_boost_percent,
    builder_boost_expires_at, research_boost_percent, research_boost_expires_at
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', account_player_tag, builder_boost_percent,
    builder_boost_expires_at, research_boost_percent, research_boost_expires_at
  FROM re_engagement_boost_settings;

  INSERT INTO building_progress_v14 (
    owner_user_id, id, account_player_tag, village, data_id, normal_level,
    building_count, supercharge_level
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', id, account_player_tag, village, data_id,
    normal_level, building_count, supercharge_level
  FROM building_progress;

  INSERT INTO magic_item_usage_events_v14 (
    owner_user_id, event_id, account_player_tag, item_id, item_type, quantity,
    used_at, source
  )
  SELECT '${LEGACY_UNCLAIMED_OWNER_ID}', event_id, account_player_tag, item_id,
    item_type, quantity, used_at, source
  FROM magic_item_usage_events;
`;

const REPLACE_LEGACY_TABLES = `
  DROP TABLE magic_item_usage_events;
  DROP TABLE building_progress;
  DROP TABLE re_engagement_boost_settings;
  DROP TABLE gold_pass_settings;
  DROP TABLE imported_boosts;
  DROP TABLE active_magic_effects;
  DROP TABLE magic_item_inventory;
  DROP TABLE entities;
  DROP TABLE structure_instances;
  DROP TABLE planner_plan_items;
  DROP TABLE planner_plans;
  DROP TABLE upgrades;
  DROP TABLE accounts;

  ALTER TABLE accounts_v14 RENAME TO accounts;
  ALTER TABLE structure_instances_v14 RENAME TO structure_instances;
  ALTER TABLE planner_plans_v14 RENAME TO planner_plans;
  ALTER TABLE planner_plan_items_v14 RENAME TO planner_plan_items;
  ALTER TABLE upgrades_v14 RENAME TO upgrades;
  ALTER TABLE entities_v14 RENAME TO entities;
  ALTER TABLE magic_item_inventory_v14 RENAME TO magic_item_inventory;
  ALTER TABLE active_magic_effects_v14 RENAME TO active_magic_effects;
  ALTER TABLE imported_boosts_v14 RENAME TO imported_boosts;
  ALTER TABLE gold_pass_settings_v14 RENAME TO gold_pass_settings;
  ALTER TABLE re_engagement_boost_settings_v14 RENAME TO re_engagement_boost_settings;
  ALTER TABLE building_progress_v14 RENAME TO building_progress;
  ALTER TABLE magic_item_usage_events_v14 RENAME TO magic_item_usage_events;
`;

const CREATE_OWNER_PREFIXED_INDEXES = `
  CREATE INDEX idx_planner_items_plan_order
    ON planner_plan_items(owner_user_id, plan_id, user_order);
  CREATE INDEX idx_structure_instances_account_entity
    ON structure_instances(owner_user_id, account_player_tag, data_id);
  CREATE UNIQUE INDEX idx_structure_instances_account_number
    ON structure_instances(owner_user_id, account_player_tag, data_id, instance_number);
  CREATE INDEX idx_upgrades_account_finish
    ON upgrades(owner_user_id, account_player_tag, finish_timestamp);
  CREATE INDEX idx_upgrades_finish
    ON upgrades(owner_user_id, finish_timestamp);
  CREATE INDEX idx_magic_effects_account_expiry
    ON active_magic_effects(owner_user_id, account_player_tag, expires_at);
  CREATE INDEX idx_re_engagement_boost_expiry
    ON re_engagement_boost_settings(
      owner_user_id, account_player_tag,
      builder_boost_expires_at, research_boost_expires_at
    );
  CREATE INDEX idx_building_progress_account
    ON building_progress(owner_user_id, account_player_tag, data_id);
  CREATE INDEX idx_magic_item_usage_account_source_time
    ON magic_item_usage_events(owner_user_id, account_player_tag, source, used_at);
  CREATE INDEX idx_magic_item_usage_account_type_time
    ON magic_item_usage_events(owner_user_id, account_player_tag, item_type, used_at);
`;

/**
 * Rebuilds every private v13 table around the composite user/village identity.
 * Legacy rows are preserved but remain quarantined until an authenticated,
 * explicit claim flow transfers them to a Clerk user.
 */
export async function getV14OwnershipSchemaState(
  db: SQLite.SQLiteDatabase,
): Promise<"legacy" | "owned"> {
  const ownerScopedTables: string[] = [];

  for (const table of PRIVATE_TABLES) {
    const columns = await db.getAllAsync<{ name: string }>(
      `PRAGMA table_info(${table})`,
    );
    if (columns.length === 0) {
      throw new Error(`V14_SCHEMA_TABLE_MISSING:${table}`);
    }
    if (columns.some((column) => column.name === "owner_user_id")) {
      ownerScopedTables.push(table);
    }
  }

  if (ownerScopedTables.length === 0) {
    return "legacy";
  }

  if (ownerScopedTables.length !== PRIVATE_TABLES.length) {
    const missingOwnerTables = PRIVATE_TABLES.filter(
      (table) => !ownerScopedTables.includes(table),
    );
    throw new Error(
      `V14_SCHEMA_PARTIAL_OWNERSHIP:${missingOwnerTables.join(",")}`,
    );
  }

  return "owned";
}

export async function migrateV14UserOwnership(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  await assertNoForeignKeyViolations(db, "before");
  const countsBefore = await getRowCounts(db);

  await db.execAsync("PRAGMA foreign_keys = OFF;");

  let transactionStarted = false;
  let committed = false;

  try {
    await db.execAsync("BEGIN IMMEDIATE;");
    transactionStarted = true;

    await db.execAsync(CREATE_OWNER_AWARE_TABLES);

    const upgradeColumns = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(upgrades)",
    );
    const hasStructureInstanceId = upgradeColumns.some(
      (column) => column.name === "structure_instance_id",
    );
    const copyLegacyRows = COPY_LEGACY_ROWS.replace(
      "__UPGRADE_STRUCTURE_INSTANCE_ID__",
      hasStructureInstanceId ? "structure_instance_id" : "NULL",
    );
    await db.execAsync(copyLegacyRows);
    await db.execAsync(REPLACE_LEGACY_TABLES);
    await db.execAsync(CREATE_OWNER_PREFIXED_INDEXES);

    const countsAfter = await getRowCounts(db);
    for (const table of PRIVATE_TABLES) {
      if (countsAfter[table] !== countsBefore[table]) {
        throw new Error(
          `V14_ROW_COUNT_MISMATCH:${table}:${countsBefore[table]}:${countsAfter[table]}`,
        );
      }
    }

    await assertNoForeignKeyViolations(db, "after");

    await db.runAsync(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [14],
    );

    await db.execAsync("COMMIT;");
    committed = true;
  } catch (error) {
    if (transactionStarted && !committed) {
      await db.execAsync("ROLLBACK;");
    }
    throw error;
  } finally {
    await db.execAsync("PRAGMA foreign_keys = ON;");
  }

  await assertNoForeignKeyViolations(db, "after_commit");
}
