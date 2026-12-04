jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: (...args: unknown[]) => mockOpenDatabaseAsync(...args),
}));

const mockOpenDatabaseAsync = jest.fn();

type MockDatabase = {
  execAsync: jest.Mock;
  getFirstAsync: jest.Mock;
  getAllAsync: jest.Mock;
  runAsync: jest.Mock;
};

function createDatabase(version = 0): MockDatabase {
  return {
    execAsync: jest.fn().mockResolvedValue(undefined),
    getFirstAsync: jest.fn(async (sql: string) =>
      sql.includes("MAX(version)") ? { version } : { count: 0 },
    ),
    getAllAsync: jest.fn(async (sql: string) =>
      sql.startsWith("PRAGMA table_info(") ? [{ name: "id" }] : [],
    ),
    runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
  };
}

function loadInitDatabase(): () => Promise<void> {
  let initDatabase!: () => Promise<void>;

  jest.isolateModules(() => {
    ({ initDatabase } = require("@/db/initDatabase"));
  });

  return initDatabase;
}

describe("initDatabase", () => {
  it("runs production migrations against a supplied isolated database", async () => {
    const database = createDatabase();
    let initializeIsolatedDatabaseForDevTest!: (
      db: never,
    ) => Promise<void>;

    jest.isolateModules(() => {
      ({ initializeIsolatedDatabaseForDevTest } = require("@/db/initDatabase"));
    });

    await initializeIsolatedDatabaseForDevTest(database as never);

    expect(mockOpenDatabaseAsync).not.toHaveBeenCalled();
    const executedSql = database.execAsync.mock.calls
      .map(([sql]) => String(sql))
      .join("\\n");
    expect(executedSql).toContain("CREATE TABLE accounts_v14");
    expect(executedSql).toContain("CREATE TABLE planner_plan_items_v14");
  });

  beforeEach(() => {
    jest.resetModules();
    mockOpenDatabaseAsync.mockReset();
  });

  it("runs all schema migrations once for concurrent callers", async () => {
    const database = createDatabase();
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();

    await Promise.all([
      initDatabase(),
      initDatabase(),
      initDatabase(),
    ]);

    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    expect(mockOpenDatabaseAsync).toHaveBeenCalledWith("coc_tracker.db", {
      enableChangeListener: true,
    });

    const executedSql = database.execAsync.mock.calls
      .map(([sql]) => String(sql))
      .join("\n");

    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS accounts");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS upgrades");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS entities");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS magic_item_inventory");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS active_magic_effects");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS imported_boosts");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS gold_pass_settings");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS re_engagement_boost_settings");
    expect(executedSql).toContain("ADD COLUMN crafted_module_levels TEXT");
    expect(executedSql).toContain("ADD COLUMN upgrade_kind");
    expect(executedSql).toContain("ADD COLUMN current_supercharge_level INTEGER");
    expect(executedSql).toContain("ADD COLUMN next_supercharge_level INTEGER");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS building_progress");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS player_profile_cache");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS magic_item_usage_events");
    expect(executedSql).toContain("ADD COLUMN restore_deferred INTEGER NOT NULL DEFAULT 0");
    expect(executedSql).toContain("CREATE TABLE accounts_v14");
    expect(executedSql).toContain("CREATE TABLE structure_instances_v14");
    expect(executedSql).toContain("CREATE TABLE planner_plans_v14");
    expect(executedSql).toContain("INSERT INTO planner_plans_v14");
    expect(executedSql).toContain("CREATE TABLE planner_plan_items_v14");
    expect(executedSql).toContain("INSERT INTO planner_plan_items_v14");
    expect(executedSql).toContain("REFERENCES planner_plans_v14(owner_user_id, id, account_player_tag)");
    expect(executedSql).toContain("DROP TABLE planner_plan_items");
    expect(executedSql).toContain("ALTER TABLE planner_plan_items_v14 RENAME TO planner_plan_items");
    expect(executedSql).toContain("DROP TABLE planner_plans");
    expect(executedSql).toContain("ALTER TABLE planner_plans_v14 RENAME TO planner_plans");
    expect(executedSql).toContain("PRIMARY KEY (owner_user_id, id)");
    expect(executedSql).toContain(
      "FOREIGN KEY (owner_user_id, account_player_tag)",
    );
    expect(executedSql).toContain(
      "ON structure_instances(owner_user_id, account_player_tag, data_id)",
    );
    expect(executedSql).toContain(
      "ON structure_instances(owner_user_id, account_player_tag, data_id, instance_number)",
    );
    expect(executedSql).toContain("PRIMARY KEY (owner_user_id, player_tag)");
    expect(executedSql).toContain("__legacy_unclaimed__");
    expect(database.getAllAsync).toHaveBeenCalledWith("PRAGMA foreign_key_check");
    expect(executedSql).toContain("ADD COLUMN item_type TEXT NOT NULL DEFAULT 'unknown'");
    expect(executedSql).toContain("idx_magic_item_usage_account_type_time");
    expect(executedSql).toContain("WHEN item_id IN ('study-soup', 'builder-bite') THEN 'snack'");
    expect(executedSql).toContain("WHEN item_id LIKE 'book-of-%' THEN 'book'");
    expect(executedSql).toContain("WHEN item_id LIKE 'hammer-of-%' THEN 'hammer'");

    expect(database.runAsync).toHaveBeenCalledTimes(17);
    expect(database.getAllAsync).toHaveBeenCalledWith(
      "PRAGMA table_info(upgrades)",
    );
  });

  it("bootstraps missing legacy planner tables before the v14 ownership migration", async () => {
    const database = createDatabase(13);
    const missingTableReads = new Map<string, number>();

    database.getAllAsync.mockImplementation(async (sql: string) => {
      const match = sql.match(/^PRAGMA table_info\((structure_instances|planner_plans|planner_plan_items)\)$/);
      if (match) {
        const table = match[1];
        const reads = missingTableReads.get(table) ?? 0;
        missingTableReads.set(table, reads + 1);
        return reads === 0 ? [] : [{ name: "id" }];
      }
      if (sql === "PRAGMA table_info(accounts)") {
        return [{ name: "player_tag" }];
      }
      return sql.startsWith("PRAGMA table_info(") ? [{ name: "id" }] : [];
    });
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();
    await expect(initDatabase()).resolves.toBeUndefined();

    const executedSql = database.execAsync.mock.calls
      .map(([sql]) => String(sql))
      .join("\\n");

    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS structure_instances");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS planner_plans");
    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS planner_plan_items");
    expect(executedSql).toContain("CREATE TABLE structure_instances_v14");
    expect(executedSql).toContain("CREATE TABLE planner_plans_v14");
    expect(missingTableReads.get("structure_instances")).toBe(2);
    expect(missingTableReads.get("planner_plans")).toBe(2);
    expect(missingTableReads.get("planner_plan_items")).toBe(2);
  });

  it("repairs a missing usage table when the recorded schema version is already current", async () => {
    const database = createDatabase(13);
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();

    await expect(initDatabase()).resolves.toBeUndefined();

    const executedSql = database.execAsync.mock.calls
      .map(([sql]) => String(sql))
      .join("\\n");

    expect(executedSql).toContain("CREATE TABLE IF NOT EXISTS magic_item_usage_events");
    expect(executedSql).toContain("item_type TEXT NOT NULL DEFAULT 'unknown'");
    expect(executedSql).toContain("idx_magic_item_usage_account_source_time");
    expect(executedSql).toContain("idx_magic_item_usage_account_type_time");
    expect(database.runAsync).toHaveBeenCalledTimes(4);
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [14],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [15],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [16],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [17],
    );
  });

  it("repairs legacy physical tables when schema_version already says 14", async () => {
    const database = createDatabase(14);
    database.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql === "PRAGMA table_info(upgrades)") {
        return [{ name: "id" }, { name: "structure_instance_id" }];
      }
      return sql.startsWith("PRAGMA table_info(") ? [{ name: "id" }] : [];
    });
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();
    await expect(initDatabase()).resolves.toBeUndefined();

    const executedSql = database.execAsync.mock.calls
      .map(([sql]) => String(sql))
      .join("\\n");

    expect(executedSql).toContain("CREATE TABLE accounts_v14");
    expect(executedSql).toContain("CREATE TABLE structure_instances_v14");
    expect(executedSql).toContain("structure_instances_v14");
    expect(executedSql).toContain("structure_instance_id TEXT");
    expect(executedSql).toContain("next_supercharge_level, structure_instance_id");
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [14],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [15],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [16],
    );
    expect(database.runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [17],
    );
  });

  it("fails closed when only some private tables have owner_user_id", async () => {
    const database = createDatabase(14);
    database.getAllAsync.mockImplementation(async (sql: string) => {
      if (sql === "PRAGMA table_info(accounts)") {
        return [{ name: "owner_user_id" }, { name: "player_tag" }];
      }
      return sql.startsWith("PRAGMA table_info(") ? [{ name: "id" }] : [];
    });
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();
    await expect(initDatabase()).rejects.toThrow(
      "V14_SCHEMA_PARTIAL_OWNERSHIP",
    );
  });

  it("allows schema initialization to retry after a migration failure", async () => {
    const database = createDatabase();
    let shouldFail = true;

    database.execAsync.mockImplementation(async (sql: string) => {
      if (
        shouldFail &&
        String(sql).includes("CREATE TABLE IF NOT EXISTS schema_version")
      ) {
        shouldFail = false;
        throw new Error("schema migration failed");
      }

      return undefined;
    });
    mockOpenDatabaseAsync.mockResolvedValue(database);

    const initDatabase = loadInitDatabase();

    await expect(initDatabase()).rejects.toThrow("schema migration failed");
    await expect(initDatabase()).resolves.toBeUndefined();

    // The connection was opened once successfully; only schema setup retries.
    expect(mockOpenDatabaseAsync).toHaveBeenCalledTimes(1);
    const schemaVersionReads = database.getFirstAsync.mock.calls.filter(
      ([sql]) => String(sql).includes("MAX(version)"),
    );
    expect(schemaVersionReads).toHaveLength(1);
    expect(database.runAsync).toHaveBeenCalledTimes(16);
  });
});
