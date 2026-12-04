import { log } from "@/utils/logger";
import * as SQLite from "expo-sqlite";
import { getDB } from "./database";
import {
  getV14OwnershipSchemaState,
  migrateV14UserOwnership,
} from "./migrations/v14UserOwnership";
import { ensureV13PlannerSchema } from "./migrations/v13PlannerSchema";
import { migrateV15ProgressionSync } from "./migrations/v15ProgressionSync";
import { migrateV16ProgressionRestoreDecision } from "./migrations/v16ProgressionRestoreDecision";
import { migrateV17OwnerProgressionBackup } from "./migrations/v17OwnerProgressionBackup";

async function getSchemaVersion(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY
    );
  `);

  const row = await db.getFirstAsync<{ version: number | null }>(
    `SELECT MAX(version) AS version FROM schema_version`
  );

  return row?.version ?? 0;
}

async function setSchemaVersion(
  db: SQLite.SQLiteDatabase,
  version: number,
) {
  await db.runAsync(
    `INSERT OR REPLACE INTO schema_version(version) VALUES (?)`,
    [version],
  );
}

async function migrateDatabase(db: SQLite.SQLiteDatabase) {
  let version = await getSchemaVersion(db);

  // log("📦 Current DB Version:", version);

  //
  // V1 - Initial schema
  //
  if (version < 1) {
    // log("🚀 Running migration V1");

    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS accounts (
        player_tag TEXT PRIMARY KEY,
        account_name TEXT NOT NULL,
        display_color TEXT NOT NULL,
        townhall_level INTEGER,
        builder_count INTEGER DEFAULT 1,
        last_updated INTEGER,
        notifications_enabled INTEGER DEFAULT 1
      );
    `);

    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS upgrades (
        id TEXT PRIMARY KEY,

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

        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE,

        UNIQUE(account_player_tag, id)
      );
    `);

    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,

        account_player_tag TEXT NOT NULL,

        data_id INTEGER,
        type TEXT,

        level INTEGER,
        cooldown INTEGER,

        is_active INTEGER DEFAULT 1,

        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE
      );
    `);

    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_upgrades_account_finish
      ON upgrades(account_player_tag, finish_timestamp);
    `);

    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_upgrades_finish
      ON upgrades(finish_timestamp);
    `);

    await setSchemaVersion(db, 1);

    version = 1;
  }

  //
  // V2 - Builder Helper Support
  //
  if (version < 2) {
    // log("🚀 Running migration V2");

    try {
      await db.execAsync(`
        ALTER TABLE upgrades
        ADD COLUMN has_helper INTEGER DEFAULT 0;
      `);

      // log("✅ has_helper added");
    } catch (e) {
      log("⏭️ has_helper already exists ", e);
    }

    try {
      await db.execAsync(`
        ALTER TABLE upgrades
        ADD COLUMN recurrent_helper INTEGER DEFAULT 0;
      `);

      // log("✅ recurrent_helper added");
    } catch (e) {
      log("⏭️ recurrent_helper already exists ", e);
    }

    try {
      await db.execAsync(`
        ALTER TABLE upgrades
        ADD COLUMN helper_applied_seconds INTEGER DEFAULT 0;
      `);

      // log("✅ helper_applied_seconds added");
    } catch (e) {
      log("⏭️ helper_applied_seconds already exists ", e);
    }

    await setSchemaVersion(db, 2);

    version = 2;
  }

  if (version < 3) {

    try {
      await db.execAsync(`
        ALTER TABLE upgrades
        ADD COLUMN village TEXT DEFAULT 'home'`);
    } catch (e) {
      log("⏭️ village already exist ", e)
    }

    try {
      await db.execAsync(`
        ALTER TABLE accounts
        ADD COLUMN builder_base_builder_count INTEGER DEFAULT 1`);
    } catch (e) {
      log("⏭️ builder_base_builder_count already exist", e)
    }
    await setSchemaVersion(db, 3);
    version = 3;
  }

  //
  // V4 - Magic Items
  //
  if (version < 4) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS magic_item_inventory (
        account_player_tag TEXT NOT NULL,
        item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(account_player_tag, item_id),
        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS active_magic_effects (
        id TEXT PRIMARY KEY,
        account_player_tag TEXT NOT NULL,
        item_id TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        expires_at INTEGER,
        village TEXT,
        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE,
        UNIQUE(account_player_tag, id)
      );

      CREATE INDEX IF NOT EXISTS idx_magic_effects_account_expiry
      ON active_magic_effects(account_player_tag, expires_at);
    `);

    await setSchemaVersion(db, 4);
    version = 4;
  }

  // V5 - imported in-game boost snapshot, separate from simulated Magic Items
  if (version < 5) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS imported_boosts (
        account_player_tag TEXT PRIMARY KEY,
        builder_boost_seconds INTEGER NOT NULL DEFAULT 0,
        lab_boost_seconds INTEGER NOT NULL DEFAULT 0,
        clocktower_boost_seconds INTEGER NOT NULL DEFAULT 0,
        exported_at INTEGER NOT NULL,
        FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
      );
    `);
    await setSchemaVersion(db, 5);
    version = 5;
  }

  // V6 - Manually configured Gold Pass boost settings.
  if (version < 6) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS gold_pass_settings (
        account_player_tag TEXT PRIMARY KEY,
        builder_boost_percent INTEGER NOT NULL DEFAULT 0
          CHECK (builder_boost_percent IN (0, 10, 15, 20)),
        research_boost_percent INTEGER NOT NULL DEFAULT 0
          CHECK (research_boost_percent IN (0, 10, 15, 20)),
        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE
      );
    `);
    await setSchemaVersion(db, 6);
    version = 6;
  }

  // V7 - Per-account return-to-game boost percentages and expiry timestamps.
  if (version < 7) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS re_engagement_boost_settings (
        account_player_tag TEXT PRIMARY KEY,
        builder_boost_percent INTEGER NOT NULL DEFAULT 0
          CHECK (builder_boost_percent BETWEEN 0 AND 100),
        builder_boost_expires_at INTEGER,
        research_boost_percent INTEGER NOT NULL DEFAULT 0
          CHECK (research_boost_percent BETWEEN 0 AND 100),
        research_boost_expires_at INTEGER,
        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_re_engagement_boost_expiry
      ON re_engagement_boost_settings(
        account_player_tag,
        builder_boost_expires_at,
        research_boost_expires_at
      );
    `);
    await setSchemaVersion(db, 7);
    version = 7;
  }

  // V8 - Persist crafted-defense module levels for aggregate icon resolution.
  if (version < 8) {
    try {
      await db.execAsync(`
        ALTER TABLE upgrades
        ADD COLUMN crafted_module_levels TEXT;
      `);
    } catch (e) {
      log("⏭️ crafted_module_levels already exists", e);
    }
    await setSchemaVersion(db, 8);
    version = 8;
  }

  // V9 - Supercharge state is stored separately from normal building levels.
  if (version < 9) {
    for (const [column, definition] of [
      ["upgrade_kind", "TEXT DEFAULT 'NORMAL'"],
      ["current_supercharge_level", "INTEGER"],
      ["next_supercharge_level", "INTEGER"],
    ] as const) {
      try {
        await db.execAsync(`ALTER TABLE upgrades ADD COLUMN ${column} ${definition};`);
      } catch (error) {
        log(`⏭️ ${column} already exists`, error);
      }
    }
    await setSchemaVersion(db, 9);
    version = 9;
  }

  // V10 - Preserve imported building levels and completed Supercharge state.
  if (version < 10) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS building_progress (
        id TEXT PRIMARY KEY,
        account_player_tag TEXT NOT NULL,
        village TEXT NOT NULL DEFAULT 'home',
        data_id INTEGER NOT NULL,
        normal_level INTEGER NOT NULL,
        building_count INTEGER NOT NULL DEFAULT 1,
        supercharge_level INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_building_progress_account
      ON building_progress(account_player_tag, data_id);
    `);
    await setSchemaVersion(db, 10);
    version = 10;
  }

  // V11 - Cache the latest fetched player profile locally per player tag.
  if (version < 11) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS player_profile_cache (
        player_tag TEXT PRIMARY KEY,
        profile_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    await setSchemaVersion(db, 11);
    version = 11;
  }


  // V12 - Record manually consumed Magic Items for account-level usage totals.
  if (version < 12) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS magic_item_usage_events (
        event_id TEXT PRIMARY KEY,
        account_player_tag TEXT NOT NULL,
        item_id TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        used_at INTEGER NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual',
        FOREIGN KEY(account_player_tag)
        REFERENCES accounts(player_tag)
        ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_magic_item_usage_account_source_time
      ON magic_item_usage_events(account_player_tag, source, used_at);
    `);
    await setSchemaVersion(db, 12);
    version = 12;
  }


  // V13 - Persist the normalized Magic Item category on each usage event.
  if (version < 13) {
    try {
      await db.execAsync(`
        ALTER TABLE magic_item_usage_events
        ADD COLUMN item_type TEXT NOT NULL DEFAULT 'unknown';
      `);
    } catch (error) {
      // A prior interrupted migration may already have added the column.
      log("⏭️ magic_item_usage_events.item_type already exists", error);
    }

    await db.execAsync(`
      UPDATE magic_item_usage_events
      SET item_type = CASE
        WHEN item_id IN (
          'builder-potion',
          'research-potion',
          'pet-potion',
          'clock-tower-potion'
        ) THEN 'potion'
        WHEN item_id IN ('study-soup', 'builder-bite') THEN 'snack'
        WHEN item_id LIKE 'book-of-%' THEN 'book'
        WHEN item_id LIKE 'hammer-of-%' THEN 'hammer'
        ELSE 'unknown'
      END;

      CREATE INDEX IF NOT EXISTS idx_magic_item_usage_account_type_time
      ON magic_item_usage_events(account_player_tag, item_type, used_at);
    `);
    await setSchemaVersion(db, 13);
    version = 13;
  }


  // Reconcile critical tables even when schema_version is ahead of the
  // physical schema (for example, after an interrupted/older migration).
  // This is intentionally idempotent and preserves all existing rows.
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS magic_item_usage_events (
      event_id TEXT PRIMARY KEY,
      account_player_tag TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_type TEXT NOT NULL DEFAULT 'unknown',
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      used_at INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      FOREIGN KEY(account_player_tag)
      REFERENCES accounts(player_tag)
      ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_magic_item_usage_account_source_time
    ON magic_item_usage_events(account_player_tag, source, used_at);

    CREATE INDEX IF NOT EXISTS idx_magic_item_usage_account_type_time
    ON magic_item_usage_events(account_player_tag, item_type, used_at);
  `);

  // Reconcile v13 planner/structure tables before the v14 ownership migration.
  // Historical bootstrap paths omitted their CREATE TABLE statements even
  // though the v14 migration and its test fixture assumed these tables existed.
  await ensureV13PlannerSchema(db);

  // V14 - The recorded version is not proof that every private table was
  // rebuilt. Inspect the physical schema so stale v14 markers can recover.
  const ownershipSchemaState = await getV14OwnershipSchemaState(db);
  if (ownershipSchemaState === "legacy") {
    await migrateV14UserOwnership(db);
  } else if (version < 14) {
    await setSchemaVersion(db, 14);
  }
  version = 14;

  // V15 - Persist dirty generations for every v1 progression aggregate write.
  if (version < 15) {
    await migrateV15ProgressionSync(db);
    version = 15;
  }

  // V16 - Persist an intentional per-device decision to defer cloud restore.
  if (version < 16) {
    await migrateV16ProgressionRestoreDecision(db);
    version = 16;
  }

  // V17 - One CAS baseline and restore decision for all linked villages.
  if (version < 17) {
    await migrateV17OwnerProgressionBackup(db);
    version = 17;
  }

  // log("✅ Database ready. Version:", version);

  // Debug only
  const cols = await db.getAllAsync(
    `PRAGMA table_info(upgrades)`
  );

  // log("📋 upgrades columns:", cols);
}

let initializationPromise: Promise<void> | null = null;

/**
 * Runs the production migration chain against an explicitly supplied,
 * disposable database for the development-only native restore harness.
 * Never pass the app's normal coc_tracker.db connection here.
 */
export async function initializeIsolatedDatabaseForDevTest(
  db: SQLite.SQLiteDatabase,
): Promise<void> {
  if (!__DEV__) {
    throw new Error("DEV_NATIVE_DATABASE_HARNESS_UNAVAILABLE");
  }
  await migrateDatabase(db);
}

/**
 * Serialize schema initialization within this JavaScript runtime.
 * A failed migration clears the in-flight promise so the caller can retry.
 */
export function initDatabase(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise;
  }

  const pending = getDB().then((db) => migrateDatabase(db));
  initializationPromise = pending;

  void pending.catch(() => {
    if (initializationPromise === pending) {
      initializationPromise = null;
    }
  });

  return pending;
}
