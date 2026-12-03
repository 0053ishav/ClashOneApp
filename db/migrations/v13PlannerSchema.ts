import type * as SQLite from "expo-sqlite";

/**
 * These tables were part of the v13 local progression schema, but older
 * production bootstrap code did not consistently create them before v14.
 * Reconcile them only while the accounts table is still legacy/unowned.
 *
 * If accounts is already owner-scoped, silently creating empty child tables
 * could conceal a damaged v14 database and make previously stored progression
 * appear to have vanished. In that case initialization fails closed.
 */
export const CREATE_MISSING_V13_PLANNER_TABLES = `
  CREATE TABLE IF NOT EXISTS structure_instances (
    id TEXT PRIMARY KEY,
    account_player_tag TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT 'home' CHECK (village = 'home'),
    data_id INTEGER NOT NULL,
    instance_number INTEGER NOT NULL,
    current_level INTEGER NOT NULL,
    supercharge_level INTEGER NOT NULL DEFAULT 0,
    identity_confidence TEXT NOT NULL DEFAULT 'stable'
      CHECK (identity_confidence IN ('stable', 'ambiguous')),
    FOREIGN KEY(account_player_tag)
      REFERENCES accounts(player_tag) ON DELETE CASCADE
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_structure_instances_account_number
    ON structure_instances(account_player_tag, data_id, instance_number);
  CREATE INDEX IF NOT EXISTS idx_structure_instances_account_entity
    ON structure_instances(account_player_tag, data_id);

  CREATE TABLE IF NOT EXISTS planner_plans (
    id TEXT PRIMARY KEY,
    account_player_tag TEXT NOT NULL,
    village TEXT NOT NULL DEFAULT 'home' CHECK (village = 'home'),
    name TEXT NOT NULL DEFAULT 'Upgrade Plan',
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL,
    snapshot_at_ms INTEGER,
    FOREIGN KEY(account_player_tag)
      REFERENCES accounts(player_tag) ON DELETE CASCADE,
    UNIQUE(id, account_player_tag)
  );

  CREATE TABLE IF NOT EXISTS planner_plan_items (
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
    PRIMARY KEY(plan_id, id),
    FOREIGN KEY(plan_id, account_player_tag)
      REFERENCES planner_plans(id, account_player_tag) ON DELETE CASCADE
  );
`;

/**
 * Reconcile the three v13 tables required by the v14 ownership migration.
 * Existing tables and their data are left untouched.
 */
export async function ensureV13PlannerSchema(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  const requiredTables = [
    "structure_instances",
    "planner_plans",
    "planner_plan_items",
  ] as const;

  const tableColumns = await Promise.all(
    requiredTables.map((table) =>
      db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`),
    ),
  );

  if (tableColumns.every((columns) => columns.length > 0)) {
    return;
  }

  const accountColumns = await db.getAllAsync<{ name: string }>(
    "PRAGMA table_info(accounts)",
  );

  if (accountColumns.length === 0) {
    throw new Error("V13_PLANNER_SCHEMA_ACCOUNTS_TABLE_MISSING");
  }

  if (accountColumns.some((column) => column.name === "owner_user_id")) {
    const missing = requiredTables.filter(
      (_table, index) => tableColumns[index]?.length === 0,
    );
    throw new Error(`V14_SCHEMA_MISSING_OWNER_TABLES:${missing.join(",")}`);
  }

  await db.execAsync(CREATE_MISSING_V13_PLANNER_TABLES);
}
