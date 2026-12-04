import type * as SQLite from "expo-sqlite";
import { migrateV15ProgressionSync } from "@/db/migrations/v15ProgressionSync";

describe("migrateV15ProgressionSync", () => {
  it("creates durable owner/player sync state and triggers for all snapshot tables", async () => {
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
    const db = { execAsync, runAsync } as unknown as SQLite.SQLiteDatabase;

    await migrateV15ProgressionSync(db);

    const statements = execAsync.mock.calls.map(([sql]) => String(sql));
    const triggerStatements = statements.filter((sql) =>
      sql.includes("CREATE TRIGGER IF NOT EXISTS"),
    );

    expect(statements[0]).toContain("CREATE TABLE IF NOT EXISTS progression_sync_state");
    expect(statements[0]).toContain("PRIMARY KEY (owner_user_id, player_tag)");
    expect(statements[0]).toContain("cloud_revision INTEGER");
    expect(triggerStatements).toHaveLength(12);
    expect(statements.join("\\n")).toContain("INSERT INTO progression_sync_state");
    expect(statements.join("\\n")).toContain("FROM accounts AS a");
    expect(statements.join("\\n")).toContain("ON CONFLICT(owner_user_id, player_tag) DO NOTHING");
    expect(triggerStatements.join("\n")).toContain("trg_sync_structure_instances_insert");
    expect(triggerStatements.join("\n")).toContain("trg_sync_planner_plan_items_update");
    expect(triggerStatements.join("\n")).toContain("trg_sync_re_engagement_boost_settings_delete");
    expect(triggerStatements.join("\n")).toContain("generation = progression_sync_state.generation + 1");
    expect(triggerStatements.join("\n")).toContain("julianday('now')");
    expect(triggerStatements.join("\n")).not.toContain("error_code = NULL");
    expect(triggerStatements.join("\n")).not.toContain("conflict_revision = NULL");
    expect(runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [15],
    );
  });
});
