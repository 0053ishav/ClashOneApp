import type * as SQLite from "expo-sqlite";

/**
 * Local sync bookkeeping is deliberately separate from the portable snapshot.
 * SQLite triggers observe every write path, including imports and planner edits,
 * so UI components and individual repositories cannot forget to enqueue sync.
 */
const PROGRESSION_TABLES = [
  "structure_instances",
  "planner_plans",
  "planner_plan_items",
  "upgrades",
  "entities",
  "building_progress",
  "magic_item_inventory",
  "active_magic_effects",
  "magic_item_usage_events",
  "imported_boosts",
  "gold_pass_settings",
  "re_engagement_boost_settings",
] as const;

function dirtyUpsert(ownerExpression: string, tagExpression: string): string {
  return `
    INSERT INTO progression_sync_state (
      owner_user_id, player_tag, generation, synced_generation,
      dirty_at_ms, retry_count, retry_at_ms, error_code, conflict_revision
    )
    VALUES (${ownerExpression}, ${tagExpression}, 1, 0, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), 0, NULL, NULL, NULL)
    ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
      generation = progression_sync_state.generation + 1,
      dirty_at_ms = excluded.dirty_at_ms,
      retry_count = 0,
      retry_at_ms = NULL,
      error_code = NULL,
      conflict_revision = NULL;
  `;
}

/**
 * Installs durable, owner-and-village-scoped dirty tracking.
 *
 * The triggers are the change-detection boundary: every committed mutation to
 * any field in the v1 progression aggregate increments its local generation.
 * Rollbacks also roll back the dirty marker because trigger writes share the
 * caller's SQLite transaction.
 */
export async function migrateV15ProgressionSync(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS progression_sync_state (
      owner_user_id TEXT NOT NULL,
      player_tag TEXT NOT NULL,
      generation INTEGER NOT NULL DEFAULT 0 CHECK (generation >= 0),
      synced_generation INTEGER NOT NULL DEFAULT 0 CHECK (synced_generation >= 0),
      dirty_at_ms INTEGER,
      last_synced_at_ms INTEGER,
      cloud_revision INTEGER,
      retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
      retry_at_ms INTEGER,
      error_code TEXT,
      conflict_revision INTEGER,
      PRIMARY KEY (owner_user_id, player_tag),
      CHECK (synced_generation <= generation)
    );

    CREATE INDEX IF NOT EXISTS idx_progression_sync_pending
      ON progression_sync_state(owner_user_id, dirty_at_ms)
      WHERE generation > synced_generation;
  `);

  for (const table of PROGRESSION_TABLES) {
    await db.execAsync(`
      CREATE TRIGGER IF NOT EXISTS trg_sync_${table}_insert
      AFTER INSERT ON ${table}
      BEGIN
        ${dirtyUpsert("NEW.owner_user_id", "NEW.account_player_tag")}
      END;

      CREATE TRIGGER IF NOT EXISTS trg_sync_${table}_delete
      AFTER DELETE ON ${table}
      BEGIN
        ${dirtyUpsert("OLD.owner_user_id", "OLD.account_player_tag")}
      END;

      CREATE TRIGGER IF NOT EXISTS trg_sync_${table}_update
      AFTER UPDATE ON ${table}
      BEGIN
        ${dirtyUpsert("OLD.owner_user_id", "OLD.account_player_tag")}
        INSERT INTO progression_sync_state (
          owner_user_id, player_tag, generation, synced_generation,
          dirty_at_ms, retry_count, retry_at_ms, error_code, conflict_revision
        )
        SELECT NEW.owner_user_id, NEW.account_player_tag, 1, 0,
               CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), 0, NULL, NULL, NULL
        WHERE OLD.owner_user_id IS NOT NEW.owner_user_id
           OR OLD.account_player_tag IS NOT NEW.account_player_tag
        ON CONFLICT(owner_user_id, player_tag) DO UPDATE SET
          generation = progression_sync_state.generation + 1,
          dirty_at_ms = excluded.dirty_at_ms,
          retry_count = 0,
          retry_at_ms = NULL,
          error_code = NULL,
          conflict_revision = NULL;
      END;
    `);
  }

  await db.runAsync(
    "INSERT OR REPLACE INTO schema_version(version) VALUES (?)",
    [15],
  );
}
