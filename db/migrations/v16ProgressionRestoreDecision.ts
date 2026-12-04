import type * as SQLite from "expo-sqlite";

/**
 * Persist an intentional decision to defer restoring a cloud snapshot on this
 * device. This is separate from error_code because it is user intent, not a
 * synchronization failure.
 */
export async function migrateV16ProgressionRestoreDecision(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(
    "PRAGMA table_info(progression_sync_state)",
  );
  if (!columns.some((column) => column.name === "restore_deferred")) {
    await db.execAsync(
      "ALTER TABLE progression_sync_state ADD COLUMN restore_deferred INTEGER NOT NULL DEFAULT 0 CHECK (restore_deferred IN (0, 1))",
    );
  }

  await db.runAsync(
    "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
    [16],
  );
}
