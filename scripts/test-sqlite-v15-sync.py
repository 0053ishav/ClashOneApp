#!/usr/bin/env python3
"""Execute production v15-v17 sync migrations and triggers against real SQLite."""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "db/migrations/v15ProgressionSync.ts").read_text(encoding="utf-8")
V16_SOURCE = (ROOT / "db/migrations/v16ProgressionRestoreDecision.ts").read_text(encoding="utf-8")
V17_SOURCE = (ROOT / "db/migrations/v17OwnerProgressionBackup.ts").read_text(encoding="utf-8")


def extract_migration_sql() -> tuple[list[str], str, str]:
    tables_match = re.search(
        r"const PROGRESSION_TABLES = \[([\s\S]*?)\] as const;",
        SOURCE,
    )
    if tables_match is None:
        raise AssertionError("Could not find progression table list")
    tables = re.findall(r'"([^"]+)"', tables_match.group(1))

    dirty_match = re.search(
        r"function dirtyUpsert\([\s\S]*?return `([\s\S]*?)`;",
        SOURCE,
    )
    if dirty_match is None:
        raise AssertionError("Could not find dirtyUpsert SQL")
    dirty_template = dirty_match.group(1)

    exec_blocks = re.findall(r"await db\.execAsync\(`([\s\S]*?)`\);", SOURCE)
    if len(exec_blocks) < 3:
        raise AssertionError("Expected state table, backfill, and trigger SQL blocks")

    trigger_match = re.search(
        r"for \(const table of PROGRESSION_TABLES\) \{\s*await db\.execAsync\(`([\s\S]*?)`\);",
        SOURCE,
    )
    if trigger_match is None:
        raise AssertionError("Could not find trigger SQL template")

    return tables, dirty_template, trigger_match.group(1)


def apply_v16_restore_decision(connection: sqlite3.Connection) -> None:
    """Apply the exact production v16 ALTER statement and verify safe defaults."""
    match = re.search(
        r'db\.execAsync\(\s*"([^"]+restore_deferred[^"]+)"\s*,?\s*\)',
        V16_SOURCE,
    )
    if match is None:
        raise AssertionError("Could not find v16 restore-decision ALTER statement")
    connection.execute(match.group(1))

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(progression_sync_state)")
    }
    assert "restore_deferred" in columns

    # Existing records remain eligible for normal sync after the migration.
    existing = connection.execute(
        "SELECT restore_deferred FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()
    assert existing[0] == 0, existing[0]

    connection.execute(
        "UPDATE progression_sync_state SET restore_deferred = 1, error_code = NULL WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    )
    deferred = connection.execute(
        "SELECT restore_deferred, error_code FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()
    assert tuple(deferred) == (1, None), tuple(deferred)


def apply_v17_owner_backup(connection: sqlite3.Connection) -> None:
    marker = "await db.execAsync(`"
    start = V17_SOURCE.index(marker) + len(marker)
    end = V17_SOURCE.index("`);", start)
    connection.executescript(V17_SOURCE[start:end])

    owner_state = connection.execute("SELECT owner_user_id, cloud_revision, restore_deferred FROM owner_progression_backup_state WHERE owner_user_id = ?", ("owner-a",)).fetchone()
    # The owner-level pause must inherit any village-level restore deferral.
    # A single deferred village pauses the entire owner backup to prevent
    # another village's automatic upload from overwriting the unresolved owner state.
    assert tuple(owner_state) == ("owner-a", None, 1), tuple(owner_state)

    empty_record = connection.execute("SELECT generation, synced_generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?", ("owner-a", "#EMPTY")).fetchone()
    assert tuple(empty_record) == (1, 0), tuple(empty_record)

    connection.execute("UPDATE accounts SET account_name = ? WHERE owner_user_id = ? AND player_tag = ?", ("renamed", "owner-a", "#EMPTY"))
    updated = connection.execute("SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?", ("owner-a", "#EMPTY")).fetchone()
    assert updated[0] == 2, updated[0]

    connection.execute("INSERT INTO accounts(owner_user_id, player_tag, account_name) VALUES (?, ?, ?)", ("owner-c", "#CCC", "new village"))
    inserted = connection.execute("SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?", ("owner-c", "#CCC")).fetchone()
    assert inserted[0] == 1, inserted[0]

    connection.execute("DELETE FROM accounts WHERE owner_user_id = ? AND player_tag = ?", ("owner-c", "#CCC"))
    deleted = connection.execute("SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?", ("owner-c", "#CCC")).fetchone()
    assert deleted[0] == 2, deleted[0]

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


def dirty_sql(template: str, owner: str, tag: str) -> str:
    return (
        template.replace("${ownerExpression}", owner)
        .replace("${tagExpression}", tag)
    )


def main() -> None:
    tables, dirty_template, trigger_template = extract_migration_sql()
    exec_blocks = re.findall(r"await db\.execAsync\(`([\s\S]*?)`\);", SOURCE)
    create_state_sql, backfill_sql = exec_blocks[0], exec_blocks[1]

    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    connection.executescript("""
      CREATE TABLE schema_version (version INTEGER PRIMARY KEY);
      CREATE TABLE accounts (
        owner_user_id TEXT NOT NULL,
        player_tag TEXT NOT NULL,
        account_name TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (owner_user_id, player_tag)
      );
    """)
    for table in tables:
        connection.execute(
            f"CREATE TABLE {table} (id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, account_player_tag TEXT NOT NULL, payload TEXT)"
        )

    connection.execute(
        "INSERT INTO accounts(owner_user_id, player_tag) VALUES (?, ?)",
        ("owner-a", "#AAA"),
    )
    connection.execute(
        "INSERT INTO accounts(owner_user_id, player_tag) VALUES (?, ?)",
        ("owner-a", "#EMPTY"),
    )
    connection.execute(
        "INSERT INTO accounts(owner_user_id, player_tag) VALUES (?, ?)",
        ("owner-b", "#BBB"),
    )
    connection.execute(
        "INSERT INTO upgrades(id, owner_user_id, account_player_tag, payload) VALUES (?, ?, ?, ?)",
        ("seed", "owner-a", "#AAA", "existing progression"),
    )

    execute_statements(connection, create_state_sql)
    execute_statements(connection, backfill_sql)

    seeded = connection.execute(
        "SELECT generation, synced_generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()
    assert tuple(seeded) == (1, 0), tuple(seeded)
    assert connection.execute(
        "SELECT 1 FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#EMPTY"),
    ).fetchone() is None

    for table in tables:
        trigger_sql = (
            trigger_template.replace("${table}", table)
            .replace(
                '${dirtyUpsert("NEW.owner_user_id", "NEW.account_player_tag")}',
                dirty_sql(dirty_template, "NEW.owner_user_id", "NEW.account_player_tag"),
            )
            .replace(
                '${dirtyUpsert("OLD.owner_user_id", "OLD.account_player_tag")}',
                dirty_sql(dirty_template, "OLD.owner_user_id", "OLD.account_player_tag"),
            )
        )
        execute_statements(connection, trigger_sql)

    trigger_count = connection.execute(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_sync_%'"
    ).fetchone()[0]
    assert trigger_count == len(tables) * 3, trigger_count

    # Insert, update, and delete each increment the durable generation.
    connection.execute(
        "INSERT INTO upgrades(id, owner_user_id, account_player_tag, payload) VALUES (?, ?, ?, ?)",
        ("change-1", "owner-a", "#AAA", "insert"),
    )
    connection.execute(
        "UPDATE upgrades SET payload = ? WHERE id = ?",
        ("update", "change-1"),
    )
    connection.execute("DELETE FROM upgrades WHERE id = ?", ("change-1",))
    generation = connection.execute(
        "SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()[0]
    assert generation == 4, generation

    # A new local mutation must not clear a conflict pause.
    connection.execute(
        "UPDATE progression_sync_state SET error_code = ?, conflict_revision = ? WHERE owner_user_id = ? AND player_tag = ?",
        ("PROGRESSION_SNAPSHOT_CONFLICT", 12, "owner-a", "#AAA"),
    )
    connection.execute(
        "INSERT INTO upgrades(id, owner_user_id, account_player_tag, payload) VALUES (?, ?, ?, ?)",
        ("after-conflict", "owner-a", "#AAA", "new local write"),
    )
    conflict = connection.execute(
        "SELECT generation, error_code, conflict_revision FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()
    assert tuple(conflict) == (5, "PROGRESSION_SNAPSHOT_CONFLICT", 12), tuple(conflict)

    # Trigger writes are part of the caller's transaction and roll back with it.
    connection.commit()
    connection.execute("BEGIN")
    connection.execute(
        "INSERT INTO upgrades(id, owner_user_id, account_player_tag, payload) VALUES (?, ?, ?, ?)",
        ("rolled-back", "owner-a", "#AAA", "rollback"),
    )
    connection.rollback()
    after_rollback = connection.execute(
        "SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-a", "#AAA"),
    ).fetchone()[0]
    assert after_rollback == 5, after_rollback

    # V16 persists an intentional restore deferral without changing sync error state.
    apply_v16_restore_decision(connection)
    apply_v17_owner_backup(connection)

    # Updating the aggregate identity dirties both the old and new owner/tag.
    connection.execute(
        "INSERT INTO upgrades(id, owner_user_id, account_player_tag, payload) VALUES (?, ?, ?, ?)",
        ("identity-change", "owner-a", "#AAA", "before"),
    )
    connection.execute(
        "UPDATE upgrades SET owner_user_id = ?, account_player_tag = ? WHERE id = ?",
        ("owner-b", "#BBB", "identity-change"),
    )
    moved = connection.execute(
        "SELECT generation FROM progression_sync_state WHERE owner_user_id = ? AND player_tag = ?",
        ("owner-b", "#BBB"),
    ).fetchone()[0]
    # The destination village was seeded dirty by v17's owner-wide backfill.
    # Moving this progression row is an additional mutation, so its generation
    # must advance from 1 to 2 rather than remain at the backfill generation.
    assert moved == 2, moved

    connection.close()
    print("v15-v17 SQLite owner backup migration and trigger checks passed")


if __name__ == "__main__":
    main()
