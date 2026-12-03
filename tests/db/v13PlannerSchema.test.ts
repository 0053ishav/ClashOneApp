import {
  CREATE_MISSING_V13_PLANNER_TABLES,
  ensureV13PlannerSchema,
} from "@/db/migrations/v13PlannerSchema";

describe("ensureV13PlannerSchema", () => {
  it("creates missing v13 planner and structure tables for a legacy account schema", async () => {
    const getAllAsync = jest.fn(async (sql: string) => {
      if (sql === "PRAGMA table_info(accounts)") {
        return [{ name: "player_tag" }];
      }
      return [];
    });
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const db = { getAllAsync, execAsync };

    await ensureV13PlannerSchema(db as never);

    expect(execAsync).toHaveBeenCalledWith(CREATE_MISSING_V13_PLANNER_TABLES);
    expect(CREATE_MISSING_V13_PLANNER_TABLES).toContain(
      "FOREIGN KEY(plan_id, account_player_tag)",
    );
    expect(CREATE_MISSING_V13_PLANNER_TABLES).toContain(
      "UNIQUE(id, account_player_tag)",
    );
  });

  it("does not rewrite or recreate tables that already exist", async () => {
    const getAllAsync = jest.fn(async () => [{ name: "id" }]);
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const db = { getAllAsync, execAsync };

    await ensureV13PlannerSchema(db as never);

    expect(execAsync).not.toHaveBeenCalled();
    expect(getAllAsync).toHaveBeenCalledTimes(3);
  });

  it("fails closed instead of creating empty tables inside a damaged v14 schema", async () => {
    const getAllAsync = jest.fn(async (sql: string) => {
      if (sql === "PRAGMA table_info(accounts)") {
        return [{ name: "owner_user_id" }, { name: "player_tag" }];
      }
      return [];
    });
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const db = { getAllAsync, execAsync };

    await expect(ensureV13PlannerSchema(db as never)).rejects.toThrow(
      "V14_SCHEMA_MISSING_OWNER_TABLES:structure_instances,planner_plans,planner_plan_items",
    );
    expect(execAsync).not.toHaveBeenCalled();
  });

  it("fails clearly when the accounts table itself is missing", async () => {
    const getAllAsync = jest.fn(async () => []);
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const db = { getAllAsync, execAsync };

    await expect(ensureV13PlannerSchema(db as never)).rejects.toThrow(
      "V13_PLANNER_SCHEMA_ACCOUNTS_TABLE_MISSING",
    );
    expect(execAsync).not.toHaveBeenCalled();
  });
});
