import type * as SQLite from "expo-sqlite";

/**
 * Owner backup revision is shared by every linked village. Per-village rows
 * remain the durable mutation outbox; this table owns the single cloud CAS
 * baseline and owner-wide pause/retry state.
 */
export async function migrateV17OwnerProgressionBackup(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS owner_progression_backup_state (
      owner_user_id TEXT PRIMARY KEY,
      cloud_revision INTEGER,
      last_synced_at_ms INTEGER,
      retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
      retry_at_ms INTEGER,
      error_code TEXT,
      conflict_revision INTEGER,
      restore_deferred INTEGER NOT NULL DEFAULT 0
        CHECK (restore_deferred IN (0, 1))
    );

    INSERT INTO owner_progression_backup_state (
      owner_user_id, cloud_revision, last_synced_at_ms,
      retry_count, retry_at_ms, error_code, conflict_revision,
      restore_deferred
    )
    SELECT owner_user_id, NULL, NULL, 0, NULL, NULL, NULL,
           MAX(restore_deferred)
    FROM progression_sync_state
    WHERE 1
    GROUP BY owner_user_id
    ON CONFLICT(owner_user_id) DO NOTHING;

    INSERT INTO progression_sync_state (
      owner_user_id, player_tag, generation, synced_generation,
      dirty_at_ms, retry_count, restore_deferred
    )
    SELECT owner_user_id, player_tag, 1, 0,
           CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER),
           0, 0
    FROM accounts
    WHERE 1
    ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
      generation = CASE
        WHEN progression_sync_state.generation > progression_sync_state.synced_generation
          THEN progression_sync_state.generation
        ELSE progression_sync_state.synced_generation + 1
      END,
      dirty_at_ms = excluded.dirty_at_ms,
      retry_count = 0,
      retry_at_ms = NULL;

    CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_insert
    AFTER INSERT ON accounts
    BEGIN
      INSERT INTO progression_sync_state (
        owner_user_id, player_tag, generation, synced_generation,
        dirty_at_ms, retry_count
      )
      VALUES (
        NEW.owner_user_id, NEW.player_tag, 1, 0,
        CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), 0
      )
      ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
        generation = progression_sync_state.generation + 1,
        dirty_at_ms = excluded.dirty_at_ms,
        retry_count = 0,
        retry_at_ms = NULL;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_update
    AFTER UPDATE ON accounts
    BEGIN
      INSERT INTO progression_sync_state (
        owner_user_id, player_tag, generation, synced_generation,
        dirty_at_ms, retry_count
      )
      VALUES (
        NEW.owner_user_id, NEW.player_tag, 1, 0,
        CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), 0
      )
      ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
        generation = progression_sync_state.generation + 1,
        dirty_at_ms = excluded.dirty_at_ms,
        retry_count = 0,
        retry_at_ms = NULL;
    END;

    CREATE TRIGGER IF NOT EXISTS trg_sync_accounts_delete
    AFTER DELETE ON accounts
    BEGIN
      INSERT INTO progression_sync_state (
        owner_user_id, player_tag, generation, synced_generation,
        dirty_at_ms, retry_count
      )
      VALUES (
        OLD.owner_user_id, OLD.player_tag, 1, 0,
        CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), 0
      )
      ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
        generation = progression_sync_state.generation + 1,
        dirty_at_ms = excluded.dirty_at_ms,
        retry_count = 0,
        retry_at_ms = NULL;
    END;
  `);

  await db.runAsync(
    "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
    [17],
  );
}
