import type * as SQLite from "expo-sqlite";
import { migrateV16ProgressionRestoreDecision } from "@/db/migrations/v16ProgressionRestoreDecision";

describe("migrateV16ProgressionRestoreDecision", () => {
  it("adds a durable restore-deferred flag and advances schema version", async () => {
    const getAllAsync = jest.fn().mockResolvedValue([
      { name: "owner_user_id" },
      { name: "player_tag" },
    ]);
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
    const db = { getAllAsync, execAsync, runAsync } as unknown as SQLite.SQLiteDatabase;

    await migrateV16ProgressionRestoreDecision(db);

    expect(getAllAsync).toHaveBeenCalledWith("PRAGMA table_info(progression_sync_state)");
    expect(execAsync).toHaveBeenCalledWith(
      "ALTER TABLE progression_sync_state ADD COLUMN restore_deferred INTEGER NOT NULL DEFAULT 0 CHECK (restore_deferred IN (0, 1))",
    );
    expect(runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [16],
    );
  });

  it("is idempotent when the column already exists", async () => {
    const getAllAsync = jest.fn().mockResolvedValue([{ name: "restore_deferred" }]);
    const execAsync = jest.fn().mockResolvedValue(undefined);
    const runAsync = jest.fn().mockResolvedValue({ changes: 1 });
    const db = { getAllAsync, execAsync, runAsync } as unknown as SQLite.SQLiteDatabase;

    await migrateV16ProgressionRestoreDecision(db);

    expect(execAsync).not.toHaveBeenCalled();
    expect(runAsync).toHaveBeenCalledWith(
      "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
      [16],
    );
  });
});
