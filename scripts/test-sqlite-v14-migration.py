#!/usr/bin/env python3
"""Execute the production v14 migration SQL against a real SQLite database."""

from __future__ import annotations

import re
import runpy
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "db/migrations/v14UserOwnership.ts").read_text(encoding="utf-8")
V13_PLANNER_SOURCE = (ROOT / "db/migrations/v13PlannerSchema.ts").read_text(encoding="utf-8")
LEGACY_OWNER = "__legacy_unclaimed__"
PRIVATE_TABLES = (
    "accounts",
    "structure_instances",
    "planner_plans",
    "planner_plan_items",
    "upgrades",
    "entities",
    "magic_item_inventory",
    "active_magic_effects",
    "imported_boosts",
    "gold_pass_settings",
    "re_engagement_boost_settings",
    "building_progress",
    "magic_item_usage_events",
)


def sql_constant(name: str) -> str:
    match = re.search(
        rf"const {name} = `([\s\S]*?)`;",
        SOURCE,
    )
    if match is None:
        raise AssertionError(f"Could not find SQL constant: {name}")
    return (match.group(1)
            .replace("${LEGACY_UNCLAIMED_OWNER_ID}", LEGACY_OWNER)
            .replace("__UPGRADE_STRUCTURE_INSTANCE_ID__", "structure_instance_id"))


def v13_planner_sql_constant(name: str) -> str:
    match = re.search(
        rf'export const {name} = `([\s\S]*?)`;',
        V13_PLANNER_SOURCE,
    )
    if match is None:
        raise AssertionError(f"Could not find v13 planner SQL constant: {name}")
    return match.group(1)


def execute_statements(connection: sqlite3.Connection, sql: str) -> None:
    statement = ""
    for line in sql.splitlines():
        statement += line + "\n"
        if sqlite3.complete_statement(statement):
            if statement.strip():
                connection.execute(statement)
            statement = ""
    if statement.strip():
        raise AssertionError(f"Incomplete SQL statement: {statement}")


def create_v13_fixture() -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    execute_statements(
        connection,
        """
        CREATE TABLE schema_version (version INTEGER PRIMARY KEY);
        INSERT INTO schema_version(version) VALUES (13);

        CREATE TABLE accounts (
          player_tag TEXT PRIMARY KEY,
          account_name TEXT NOT NULL,
          display_color TEXT NOT NULL,
          townhall_level INTEGER,
          builder_count INTEGER DEFAULT 1,
          last_updated INTEGER,
          notifications_enabled INTEGER DEFAULT 1,
          builder_base_builder_count INTEGER DEFAULT 1
        );

        CREATE TABLE upgrades (
          id TEXT PRIMARY KEY,
          account_player_tag TEXT NOT NULL,
          data_id INTEGER, entity TEXT, type TEXT, sub_type TEXT,
          upgrade_type TEXT, builder_type TEXT, builder_slot TEXT, lab_slot TEXT,
          current_level INTEGER, next_level INTEGER, start_time INTEGER,
          duration_minutes INTEGER, finish_timestamp INTEGER,
          is_completed INTEGER DEFAULT 0, source TEXT, is_crafted INTEGER DEFAULT 0,
          module_id INTEGER, has_helper INTEGER DEFAULT 0,
          recurrent_helper INTEGER DEFAULT 0, helper_applied_seconds INTEGER DEFAULT 0,
          village TEXT DEFAULT 'home', crafted_module_levels TEXT,
          upgrade_kind TEXT DEFAULT 'NORMAL', current_supercharge_level INTEGER,
          next_supercharge_level INTEGER,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE,
          UNIQUE(account_player_tag, id)
        );

        CREATE TABLE entities (
          id TEXT PRIMARY KEY, account_player_tag TEXT NOT NULL,
          data_id INTEGER, type TEXT, level INTEGER, cooldown INTEGER,
          is_active INTEGER DEFAULT 1,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE magic_item_inventory (
          account_player_tag TEXT NOT NULL, item_id TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(account_player_tag, item_id),
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE active_magic_effects (
          id TEXT PRIMARY KEY, account_player_tag TEXT NOT NULL, item_id TEXT NOT NULL,
          started_at INTEGER NOT NULL, expires_at INTEGER, village TEXT,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE,
          UNIQUE(account_player_tag, id)
        );

        CREATE TABLE imported_boosts (
          account_player_tag TEXT PRIMARY KEY,
          builder_boost_seconds INTEGER NOT NULL DEFAULT 0,
          lab_boost_seconds INTEGER NOT NULL DEFAULT 0,
          clocktower_boost_seconds INTEGER NOT NULL DEFAULT 0,
          exported_at INTEGER NOT NULL,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE gold_pass_settings (
          account_player_tag TEXT PRIMARY KEY,
          builder_boost_percent INTEGER NOT NULL DEFAULT 0
            CHECK(builder_boost_percent IN (0, 10, 15, 20)),
          research_boost_percent INTEGER NOT NULL DEFAULT 0
            CHECK(research_boost_percent IN (0, 10, 15, 20)),
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE re_engagement_boost_settings (
          account_player_tag TEXT PRIMARY KEY,
          builder_boost_percent INTEGER NOT NULL DEFAULT 0
            CHECK(builder_boost_percent BETWEEN 0 AND 100),
          builder_boost_expires_at INTEGER,
          research_boost_percent INTEGER NOT NULL DEFAULT 0
            CHECK(research_boost_percent BETWEEN 0 AND 100),
          research_boost_expires_at INTEGER,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE building_progress (
          id TEXT PRIMARY KEY, account_player_tag TEXT NOT NULL,
          village TEXT NOT NULL DEFAULT 'home', data_id INTEGER NOT NULL,
          normal_level INTEGER NOT NULL, building_count INTEGER NOT NULL DEFAULT 1,
          supercharge_level INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE magic_item_usage_events (
          event_id TEXT PRIMARY KEY, account_player_tag TEXT NOT NULL,
          item_id TEXT NOT NULL, item_type TEXT NOT NULL DEFAULT 'unknown',
          quantity INTEGER NOT NULL CHECK(quantity > 0), used_at INTEGER NOT NULL,
          source TEXT NOT NULL DEFAULT 'manual',
          FOREIGN KEY(account_player_tag) REFERENCES accounts(player_tag) ON DELETE CASCADE
        );

        CREATE TABLE player_profile_cache (
          player_tag TEXT PRIMARY KEY, profile_json TEXT NOT NULL, updated_at INTEGER NOT NULL
        );

        CREATE INDEX idx_upgrades_account_finish
          ON upgrades(account_player_tag, finish_timestamp);
        CREATE INDEX idx_upgrades_finish ON upgrades(finish_timestamp);
        CREATE INDEX idx_magic_effects_account_expiry
          ON active_magic_effects(account_player_tag, expires_at);
        CREATE INDEX idx_re_engagement_boost_expiry
          ON re_engagement_boost_settings(
            account_player_tag, builder_boost_expires_at, research_boost_expires_at
          );
        CREATE INDEX idx_building_progress_account
          ON building_progress(account_player_tag, data_id);
        CREATE INDEX idx_magic_item_usage_account_source_time
          ON magic_item_usage_events(account_player_tag, source, used_at);
        CREATE INDEX idx_magic_item_usage_account_type_time
          ON magic_item_usage_events(account_player_tag, item_type, used_at);
        """,
    )

    # Use production bootstrap DDL rather than a test-only planner schema.
    execute_statements(
        connection,
        v13_planner_sql_constant("CREATE_MISSING_V13_PLANNER_TABLES"),
    )

    tag = "#ABC123"
    connection.execute(
        "INSERT INTO accounts VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (tag, "Legacy Village", "#FF0000", 17, 6, 123, 1, 2),
    )
    connection.execute(
        """INSERT INTO planner_plans (
          id, account_player_tag, village, name, created_at_ms, updated_at_ms, snapshot_at_ms
        ) VALUES ('plan-1', ?, 'home', 'Legacy Plan', 100, 200, 150)""",
        (tag,),
    )
    connection.execute(
        """INSERT INTO planner_plan_items (
          id, plan_id, account_player_tag, candidate_id, target_level,
          lane_json, user_order, created_at_ms, updated_at_ms, structure_instance_id
        ) VALUES ('item-1', 'plan-1', ?, 'candidate-1', 17,
          '{"lane":"builder"}', 4, 110, 210, 'structure-123')""",
        (tag,),
    )
    connection.execute(
        """INSERT INTO structure_instances (
          id, account_player_tag, village, data_id, instance_number,
          current_level, supercharge_level, identity_confidence
        ) VALUES ('structure-123', ?, 'home', 3, 1, 16, 2, 'ambiguous')""",
        (tag,),
    )
    connection.execute(
        """INSERT INTO upgrades (
          id, account_player_tag, data_id, entity, type, sub_type, upgrade_type,
          builder_type, builder_slot, lab_slot, current_level, next_level,
          start_time, duration_minutes, finish_timestamp, is_completed, source,
          is_crafted, module_id, has_helper, recurrent_helper, helper_applied_seconds,
          village, crafted_module_levels, upgrade_kind, current_supercharge_level,
          next_supercharge_level
        ) VALUES (?, ?, 1, 'Archer Tower', 'BUILDING', NULL, 'BUILDER',
          'BUILDER', '1', NULL, 16, 17, 100, 60, 3700, 0, 'json', 0, NULL,
          0, 0, 0, 'home', NULL, 'NORMAL', NULL, NULL)""",
        ("upgrade-1", tag),
    )
    connection.execute(
        "ALTER TABLE upgrades ADD COLUMN structure_instance_id TEXT"
    )
    connection.execute(
        "UPDATE upgrades SET structure_instance_id = 'structure-123' WHERE id = 'upgrade-1'"
    )
    connection.execute(
        "INSERT INTO entities VALUES ('entity-1', ?, 2, 'pet', 5, 60, 1)", (tag,)
    )
    connection.execute(
        "INSERT INTO magic_item_inventory VALUES (?, 'builder-potion', 2)", (tag,)
    )
    connection.execute(
        "INSERT INTO active_magic_effects VALUES ('effect-1', ?, 'builder-potion', 100, 200, 'home')",
        (tag,),
    )
    connection.execute(
        "INSERT INTO imported_boosts VALUES (?, 3600, 1800, 900, 123)", (tag,)
    )
    connection.execute(
        "INSERT INTO gold_pass_settings VALUES (?, 20, 15)", (tag,)
    )
    connection.execute(
        "INSERT INTO re_engagement_boost_settings VALUES (?, 10, 500, 15, 600)", (tag,)
    )
    connection.execute(
        "INSERT INTO building_progress VALUES ('building-1', ?, 'home', 3, 16, 2, 1)",
        (tag,),
    )
    connection.execute(
        "INSERT INTO magic_item_usage_events VALUES ('event-1', ?, 'builder-potion', 'potion', 1, 123, 'manual')",
        (tag,),
    )
    connection.execute(
        "INSERT INTO player_profile_cache VALUES (?, '{\"name\":\"Public\"}', 123)",
        (tag,),
    )
    connection.commit()
    return connection


def row_counts(connection: sqlite3.Connection) -> dict[str, int]:
    return {
        table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in PRIVATE_TABLES
    }


def run_migration(connection: sqlite3.Connection) -> None:
    connection.execute("PRAGMA foreign_keys = OFF")
    connection.execute("BEGIN IMMEDIATE")
    try:
        execute_statements(connection, sql_constant("CREATE_OWNER_AWARE_TABLES"))
        execute_statements(connection, sql_constant("COPY_LEGACY_ROWS"))
        execute_statements(connection, sql_constant("REPLACE_LEGACY_TABLES"))
        execute_statements(connection, sql_constant("CREATE_OWNER_PREFIXED_INDEXES"))
        violations = connection.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise AssertionError(f"Foreign key violations: {violations}")
        connection.execute("INSERT OR REPLACE INTO schema_version(version) VALUES (14)")
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.execute("PRAGMA foreign_keys = ON")


def test_failed_migration_rolls_back(connection: sqlite3.Connection) -> None:
    original_counts = row_counts(connection)
    original_account = connection.execute("SELECT * FROM accounts").fetchone()

    connection.execute("PRAGMA foreign_keys = OFF")
    connection.execute("BEGIN IMMEDIATE")
    try:
        execute_statements(connection, sql_constant("CREATE_OWNER_AWARE_TABLES"))
        connection.execute(
            """CREATE TRIGGER force_v14_copy_failure
            BEFORE INSERT ON magic_item_usage_events_v14
            BEGIN SELECT RAISE(ABORT, 'injected migration failure'); END"""
        )
        try:
            execute_statements(connection, sql_constant("COPY_LEGACY_ROWS"))
        except sqlite3.IntegrityError:
            pass
        else:
            raise AssertionError("Injected migration failure did not occur")
        connection.rollback()
    finally:
        connection.execute("PRAGMA foreign_keys = ON")

    assert row_counts(connection) == original_counts
    assert tuple(connection.execute("SELECT * FROM accounts").fetchone()) == tuple(original_account)
    assert connection.execute(
        "SELECT MAX(version) FROM schema_version"
    ).fetchone()[0] == 13
    assert connection.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE name = 'accounts_v14'"
    ).fetchone()[0] == 0


def test_v13_planner_bootstrap_is_idempotent() -> None:
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("CREATE TABLE accounts (player_tag TEXT PRIMARY KEY)")
    bootstrap_sql = v13_planner_sql_constant("CREATE_MISSING_V13_PLANNER_TABLES")
    execute_statements(connection, bootstrap_sql)
    execute_statements(connection, bootstrap_sql)

    tables = {
        row[0]
        for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        )
    }
    assert {"structure_instances", "planner_plans", "planner_plan_items"} <= tables

    planner_item_fk = connection.execute(
        "PRAGMA foreign_key_list(planner_plan_items)"
    ).fetchall()
    assert {(row["from"], row["to"], row["table"]) for row in planner_item_fk} == {
        ("plan_id", "id", "planner_plans"),
        ("account_player_tag", "account_player_tag", "planner_plans"),
    }


def main() -> None:
    test_v13_planner_bootstrap_is_idempotent()
    connection = create_v13_fixture()
    test_failed_migration_rolls_back(connection)

    counts_before = row_counts(connection)
    run_migration(connection)
    counts_after = row_counts(connection)
    assert counts_after == counts_before, (counts_before, counts_after)

    tag = "#ABC123"
    assert connection.execute(
        "SELECT owner_user_id FROM accounts WHERE player_tag = ?", (tag,)
    ).fetchone()[0] == LEGACY_OWNER

    assert connection.execute(
        "SELECT owner_user_id FROM planner_plans WHERE id = 'plan-1'"
    ).fetchone()[0] == LEGACY_OWNER
    planner_plan = connection.execute(
        """SELECT account_player_tag, village, name, created_at_ms, updated_at_ms, snapshot_at_ms
           FROM planner_plans WHERE id = 'plan-1'"""
    ).fetchone()
    assert tuple(planner_plan) == (tag, "home", "Legacy Plan", 100, 200, 150)
    planner_fk = connection.execute("PRAGMA foreign_key_list(planner_plans)").fetchall()
    assert {(row["from"], row["to"], row["table"]) for row in planner_fk} == {
        ("owner_user_id", "owner_user_id", "accounts"),
        ("account_player_tag", "player_tag", "accounts"),
    }
    assert connection.execute(
        "SELECT owner_user_id FROM planner_plan_items WHERE id = 'item-1'"
    ).fetchone()[0] == LEGACY_OWNER
    planner_item = connection.execute(
        """SELECT plan_id, account_player_tag, candidate_id, target_level,
                  lane_json, user_order, created_at_ms, updated_at_ms, structure_instance_id
           FROM planner_plan_items WHERE id = 'item-1'"""
    ).fetchone()
    assert tuple(planner_item) == (
        "plan-1", tag, "candidate-1", 17, '{"lane":"builder"}', 4, 110, 210, "structure-123"
    )
    planner_item_fk = connection.execute(
        "PRAGMA foreign_key_list(planner_plan_items)"
    ).fetchall()
    assert {(row["from"], row["to"], row["table"]) for row in planner_item_fk} == {
        ("owner_user_id", "owner_user_id", "planner_plans"),
        ("plan_id", "id", "planner_plans"),
        ("account_player_tag", "account_player_tag", "planner_plans"),
    }
    assert connection.execute(
        "SELECT owner_user_id FROM structure_instances WHERE id = 'structure-123'"
    ).fetchone()[0] == LEGACY_OWNER
    structure = connection.execute(
        """SELECT account_player_tag, village, data_id, instance_number,
                  current_level, supercharge_level, identity_confidence
           FROM structure_instances WHERE id = 'structure-123'"""
    ).fetchone()
    assert tuple(structure) == (tag, "home", 3, 1, 16, 2, "ambiguous")
    structure_fk = connection.execute(
        "PRAGMA foreign_key_list(structure_instances)"
    ).fetchall()
    assert {(row["from"], row["to"], row["table"]) for row in structure_fk} == {
        ("owner_user_id", "owner_user_id", "accounts"),
        ("account_player_tag", "player_tag", "accounts"),
    }
    structure_indexes = {
        row["name"]: row["sql"]
        for row in connection.execute(
            """SELECT name, sql FROM sqlite_master
               WHERE type = 'index' AND tbl_name = 'structure_instances'
                 AND sql IS NOT NULL"""
        )
    }
    assert "ON structure_instances(owner_user_id, account_player_tag, data_id)" in structure_indexes[
        "idx_structure_instances_account_entity"
    ]
    assert "ON structure_instances(owner_user_id, account_player_tag, data_id, instance_number)" in structure_indexes[
        "idx_structure_instances_account_number"
    ]
    assert connection.execute(
        "SELECT owner_user_id FROM upgrades WHERE id = 'upgrade-1'"
    ).fetchone()[0] == LEGACY_OWNER
    assert connection.execute(
        "SELECT structure_instance_id FROM upgrades WHERE id = 'upgrade-1'"
    ).fetchone()[0] == "structure-123"

    # The same Clash tag and child IDs can now exist independently per Clerk user.
    connection.execute(
        """INSERT INTO accounts (
          owner_user_id, player_tag, account_name, display_color
        ) VALUES ('user_b', ?, 'Second Owner', '#00FF00')""",
        (tag,),
    )
    connection.execute(
        """INSERT INTO upgrades (
          owner_user_id, id, account_player_tag, entity
        ) VALUES ('user_b', 'upgrade-1', ?, 'Independent Upgrade')""",
        (tag,),
    )

    # The same structure identity can exist for a different owner without colliding.
    connection.execute(
        """INSERT INTO structure_instances (
          owner_user_id, id, account_player_tag, village, data_id,
          instance_number, current_level, supercharge_level, identity_confidence
        ) VALUES ('user_b', 'structure-123', ?, 'home', 3, 1, 10, 0, 'stable')""",
        (tag,),
    )

    # The planner item must not be able to reference a plan owned by another user.
    try:
        connection.execute(
            """INSERT INTO planner_plan_items (
              owner_user_id, id, plan_id, account_player_tag, candidate_id,
              target_level, lane_json, user_order, created_at_ms, updated_at_ms
            ) VALUES ('user_b', 'bad-plan-item', 'plan-1', ?, 'candidate-x',
              18, '{}', 1, 1, 1)""",
            (tag,),
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("Cross-owner planner item unexpectedly inserted")

    # Composite foreign keys prevent cross-owner children.
    try:
        connection.execute(
            """INSERT INTO entities (
              owner_user_id, id, account_player_tag
            ) VALUES ('user_b', 'bad-child', '#DOESNOTEXIST')"""
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("Cross-owner orphan child unexpectedly inserted")

    # Cascading a user's village must not delete the legacy owner's records.
    connection.execute(
        "DELETE FROM accounts WHERE owner_user_id = 'user_b' AND player_tag = ?",
        (tag,),
    )
    assert connection.execute(
        "SELECT COUNT(*) FROM upgrades WHERE owner_user_id = ? AND id = 'upgrade-1'",
        (LEGACY_OWNER,),
    ).fetchone()[0] == 1
    assert connection.execute(
        "SELECT COUNT(*) FROM structure_instances WHERE owner_user_id = ? AND id = 'structure-123'",
        (LEGACY_OWNER,),
    ).fetchone()[0] == 1
    assert connection.execute(
        "SELECT COUNT(*) FROM structure_instances WHERE owner_user_id = 'user_b'"
    ).fetchone()[0] == 0
    assert connection.execute("PRAGMA foreign_key_check").fetchall() == []

    profile = connection.execute(
        "SELECT profile_json FROM player_profile_cache WHERE player_tag = ?", (tag,)
    ).fetchone()[0]
    assert profile == '{"name":"Public"}'
    assert connection.execute(
        "SELECT MAX(version) FROM schema_version"
    ).fetchone()[0] == 14

    test_progression_restore_sql_against_real_schema(connection)
    print("SQLite v14 migration and progression restore: preservation, rollback, owner isolation, and FK checks passed.")



def apply_restore_snapshot(
    connection: sqlite3.Connection,
    owner_id: str,
    player_tag: str,
) -> None:
    """Mirror the restore executor's ordered DELETE/INSERT SQL against real SQLite."""
    delete_order = (
        "planner_plan_items",
        "planner_plans",
        "upgrades",
        "entities",
        "structure_instances",
        "building_progress",
        "active_magic_effects",
        "magic_item_usage_events",
        "magic_item_inventory",
        "imported_boosts",
        "gold_pass_settings",
        "re_engagement_boost_settings",
    )
    for table in delete_order:
        connection.execute(
            f"DELETE FROM {table} WHERE owner_user_id = ? AND account_player_tag = ?",
            (owner_id, player_tag),
        )

    # These column lists intentionally match progressionSnapshotRestoreService.ts.
    groups = (
        (
            "structure_instances",
            ("id", "village", "data_id", "instance_number", "current_level",
             "supercharge_level", "identity_confidence"),
            (("structure-new", "home", 100, 1, 12, 2, "stable"),),
        ),
        (
            "planner_plans",
            ("id", "village", "name", "created_at_ms", "updated_at_ms", "snapshot_at_ms"),
            (("plan-new", "home", "Restored plan", 1000, 1100, None),),
        ),
        (
            "planner_plan_items",
            ("id", "plan_id", "candidate_id", "target_level", "lane_json",
             "user_order", "created_at_ms", "updated_at_ms", "structure_instance_id"),
            (("item-new", "plan-new", "building-100", 13, '{"builder":1}',
              0, 1010, 1020, "structure-new"),),
        ),
        (
            "upgrades",
            ("id", "village", "data_id", "entity", "type", "sub_type",
             "upgrade_type", "builder_type", "builder_slot", "lab_slot",
             "current_level", "next_level", "start_time", "duration_minutes",
             "finish_timestamp", "is_completed", "source", "is_crafted",
             "module_id", "has_helper", "recurrent_helper", "helper_applied_seconds",
             "crafted_module_levels", "upgrade_kind", "current_supercharge_level",
             "next_supercharge_level", "structure_instance_id"),
            (("upgrade-new", "home", 100, "Archer Tower", "BUILDING", None,
              "BUILDER", "BUILDER", "1", None, 12, 13, 1000, 60, 4600, 0,
              "manual", 0, None, 0, 0, 0, None, "NORMAL", None, None,
              "structure-new"),),
        ),
        (
            "entities",
            ("id", "data_id", "type", "level", "cooldown", "is_active"),
            (("entity-new", 200, "pet", 10, 30, 1),),
        ),
        (
            "building_progress",
            ("id", "village", "data_id", "normal_level", "building_count",
             "supercharge_level"),
            (("building-new", "home", 100, 12, 1, 2),),
        ),
        (
            "magic_item_inventory",
            ("item_id", "quantity"),
            (("book-of-building", 2),),
        ),
        (
            "active_magic_effects",
            ("id", "item_id", "started_at", "expires_at", "village"),
            (("effect-new", "builder-potion", 1000, 2000, "home"),),
        ),
        (
            "magic_item_usage_events",
            ("event_id", "item_id", "item_type", "quantity", "used_at", "source"),
            (("event-new", "builder-potion", "potion", 1, 1000, "manual"),),
        ),
    )

    for table, fields, rows in groups:
        columns = ("owner_user_id", "account_player_tag", *fields)
        placeholders = ", ".join("?" for _ in columns)
        sql = f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders})"
        for row in rows:
            connection.execute(sql, (owner_id, player_tag, *row))

    singletons = (
        (
            "imported_boosts",
            ("builder_boost_seconds", "lab_boost_seconds",
             "clocktower_boost_seconds", "exported_at"),
            (3600, 1800, 900, 1200),
        ),
        (
            "gold_pass_settings",
            ("builder_boost_percent", "research_boost_percent"),
            (20, 15),
        ),
        (
            "re_engagement_boost_settings",
            ("builder_boost_percent", "builder_boost_expires_at",
             "research_boost_percent", "research_boost_expires_at"),
            (10, 3000, 15, 4000),
        ),
    )
    for table, fields, row in singletons:
        columns = ("owner_user_id", "account_player_tag", *fields)
        placeholders = ", ".join("?" for _ in columns)
        sql = f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders})"
        connection.execute(sql, (owner_id, player_tag, *row))


def test_progression_restore_sql_against_real_schema(
    connection: sqlite3.Connection,
) -> None:
    """Exercise all 12 restore groups, FK order, replacement, isolation and rollback."""
    owner_id = "restore-user"
    other_owner_id = "other-user"
    tag = "#ABC123"

    connection.execute(
        """INSERT INTO accounts (
          owner_user_id, player_tag, account_name, display_color
        ) VALUES (?, ?, 'Restore Target', '#123456')""",
        (owner_id, tag),
    )
    connection.execute(
        """INSERT INTO accounts (
          owner_user_id, player_tag, account_name, display_color
        ) VALUES (?, ?, 'Other Owner', '#654321')""",
        (other_owner_id, tag),
    )

    # Existing target data must be replaced; another owner's same-tag data must survive.
    connection.execute(
        """INSERT INTO planner_plans (
          owner_user_id, id, account_player_tag, village, name, created_at_ms, updated_at_ms
        ) VALUES (?, 'old-plan', ?, 'home', 'Old plan', 1, 2)""",
        (owner_id, tag),
    )
    connection.execute(
        """INSERT INTO planner_plan_items (
          owner_user_id, id, plan_id, account_player_tag, candidate_id,
          target_level, lane_json, user_order, created_at_ms, updated_at_ms
        ) VALUES (?, 'old-item', 'old-plan', ?, 'old-candidate', 2, '{}', 0, 1, 2)""",
        (owner_id, tag),
    )
    connection.execute(
        """INSERT INTO upgrades (
          owner_user_id, id, account_player_tag, entity
        ) VALUES (?, 'old-upgrade', ?, 'Old upgrade')""",
        (owner_id, tag),
    )
    connection.execute(
        """INSERT INTO upgrades (
          owner_user_id, id, account_player_tag, entity
        ) VALUES (?, 'other-upgrade', ?, 'Other owner data')""",
        (other_owner_id, tag),
    )
    connection.commit()

    # An injected child-insert failure must roll back the preceding deletes and inserts.
    connection.execute(
        """CREATE TRIGGER fail_restore_child
        BEFORE INSERT ON planner_plan_items
        BEGIN SELECT RAISE(ABORT, 'injected restore failure'); END"""
    )
    connection.execute("BEGIN IMMEDIATE")
    try:
        try:
            apply_restore_snapshot(connection, owner_id, tag)
        except sqlite3.IntegrityError as error:
            assert "injected restore failure" in str(error)
        else:
            raise AssertionError("Injected restore failure did not occur")
        connection.rollback()
    finally:
        connection.execute("DROP TRIGGER fail_restore_child")

    assert connection.execute(
        "SELECT COUNT(*) FROM planner_plans WHERE owner_user_id = ? AND id = 'old-plan'",
        (owner_id,),
    ).fetchone()[0] == 1
    assert connection.execute(
        "SELECT COUNT(*) FROM upgrades WHERE owner_user_id = ? AND id = 'old-upgrade'",
        (owner_id,),
    ).fetchone()[0] == 1

    connection.execute("BEGIN IMMEDIATE")
    apply_restore_snapshot(connection, owner_id, tag)
    connection.commit()

    assert connection.execute(
        "SELECT COUNT(*) FROM planner_plans WHERE owner_user_id = ? AND id = 'old-plan'",
        (owner_id,),
    ).fetchone()[0] == 0
    assert connection.execute(
        "SELECT COUNT(*) FROM planner_plan_items WHERE owner_user_id = ? AND id = 'old-item'",
        (owner_id,),
    ).fetchone()[0] == 0
    assert connection.execute(
        "SELECT COUNT(*) FROM upgrades WHERE owner_user_id = ? AND id = 'old-upgrade'",
        (owner_id,),
    ).fetchone()[0] == 0

    # Every snapshot group is written, and the planner composite FK is satisfied.
    expected_counts = {
        "structure_instances": 1,
        "planner_plans": 1,
        "planner_plan_items": 1,
        "upgrades": 1,
        "entities": 1,
        "building_progress": 1,
        "magic_item_inventory": 1,
        "active_magic_effects": 1,
        "magic_item_usage_events": 1,
        "imported_boosts": 1,
        "gold_pass_settings": 1,
        "re_engagement_boost_settings": 1,
    }
    for table, expected in expected_counts.items():
        actual = connection.execute(
            f"SELECT COUNT(*) FROM {table} WHERE owner_user_id = ? AND account_player_tag = ?",
            (owner_id, tag),
        ).fetchone()[0]
        assert actual == expected, (table, actual, expected)

    # The local account record is deliberately outside the progression replacement.
    account = connection.execute(
        "SELECT account_name, display_color FROM accounts WHERE owner_user_id = ? AND player_tag = ?",
        (owner_id, tag),
    ).fetchone()
    assert tuple(account) == ("Restore Target", "#123456")

    # Restore is owner-scoped even when two owners have the same Clash player tag.
    other_upgrade = connection.execute(
        "SELECT entity FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ? AND id = 'other-upgrade'",
        (other_owner_id, tag),
    ).fetchone()
    assert other_upgrade[0] == "Other owner data"
    assert connection.execute("PRAGMA foreign_key_check").fetchall() == []



if __name__ == "__main__":
    main()
    runpy.run_path(str(ROOT / "scripts/test-sqlite-v15-sync.py"), run_name="__main__")
