import type * as SQLite from "expo-sqlite";
import { migrateV17OwnerProgressionBackup } from "@/db/migrations/v17OwnerProgressionBackup";

describe("migrateV17OwnerProgressionBackup", () => {
  it("creates one owner revision state and account metadata dirty triggers", async () => {
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
    const db = { execAsync, runAsync } as unknown as SQLite.SQLiteDatabase;

    await migrateV17OwnerProgressionBackup(db);

    const sql = execAsync.mock.calls.map(([statement]) => String(statement)).join("\n");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS owner_progression_backup_state");
    expect(sql).toContain("MAX(restore_deferred)");
    expect(sql).toContain("CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_insert");
    expect(sql).toContain("CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_update");
    expect(sql).toContain("CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_delete");
    expect(sql).toContain("generation = progression_sync_state.generation + 1");
    expect(runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [17],
    );
  });
});
