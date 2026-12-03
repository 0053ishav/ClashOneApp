# Cloud progression snapshot restore v1

## Scope

`restoreCloudProgressionSnapshot` applies one previously inspected cloud snapshot to an existing local account. It is an explicit, one-shot operation. It does not create local account metadata, merge local and cloud rows, schedule sync, or alter account display metadata.

## Required caller decision

The caller must provide:
- The authenticated Supabase client.
- The target `playerTag`.
- The exact cloud revision shown during inspection.
- The matching confirmation: `restore_into_empty_local_account` or `replace_existing_local_progression`.
- The validated snapshot candidate shown to the user.

A missing local account is rejected. Account metadata setup remains a separate workflow.

## Preflight and concurrency

Before opening a local transaction, the service:
1. Validates the candidate's aggregate format and every row's exact field set and SQLite scalar types.
2. Validates the confirmation discriminator at runtime, maps the snapshot into detached SQLite scalar rows, and captures a canonical candidate fingerprint before the first asynchronous boundary.
3. Captures the current authenticated owner capability and opens the owner-scoped SQLite connection.
4. Fetches the cloud snapshot again through the owner-scoped Supabase repository.
5. Rejects a missing or changed cloud revision with `ProgressionSnapshotConflictError`.
6. Rejects unsupported schema versions and candidate contents that differ from the original canonical candidate fingerprint.
7. Verifies that the local account still exists.

The revision check is an optimistic concurrency boundary. A restore always applies the exact candidate revision the user confirmed; it never silently substitutes a newer revision.

## Strict row mapping

The restore mapper is an explicit allowlist for the v1 exporter columns. Every collection row and singleton object must have exactly the expected camelCase fields. Unknown fields (including owner IDs), missing fields, nested values, non-finite/non-integer numbers, invalid nullable values, and non-0/1 SQLite boolean flags are rejected before local writes.

The mapper converts only the explicit field names to their SQLite column names through fixed per-table insert statements. The authenticated owner ID and player tag are injected by the service; they are never accepted from snapshot JSON. The exporter reads all 12 groups inside one Expo SQLite exclusive transaction so a snapshot cannot combine rows observed on opposite sides of a concurrent local mutation. This follows the [Expo SDK 54 SQLite transaction API](https://github.com/expo/expo/blob/sdk-54/packages/expo-sqlite/src/SQLiteDatabase.ts#L134-L179): queries inside the callback use its `txn` connection.

## Transaction behavior

The service uses Expo SQLite's `withExclusiveTransactionAsync` and routes every transactional query through its `txn` connection. This prevents unrelated app queries on the shared connection from joining the restore transaction. Because Expo opens a separate connection and does not inherit `PRAGMA foreign_keys` from the app connection, the service runs `PRAGMA foreign_key_check` before commit and rejects any violation. The SDK commits on callback success and rolls back on rejection. Inside that transaction, the service rechecks local progression presence and requires it to match the confirmation:
- Empty local progression requires `restore_into_empty_local_account`.
- Non-empty local progression requires `replace_existing_local_progression`.

It deletes only rows matching both `owner_user_id` and `account_player_tag`. Planner items are deleted before plans. Existing account metadata is preserved. All 12 progression groups are replaced in the same SQLite transaction; planner plans are inserted before planner items to satisfy the composite foreign key. Any failed write or owner-context change before commit triggers rollback.

## Not implemented

- Creating a missing local account or importing account display metadata.
- Merge semantics or selective restore.
- Background sync, retry/outbox, or automatic conflict resolution.
- A user-facing restore confirmation screen.
- Device-level backup export before replacement.

## Verification boundary

Jest unit tests cover revision conflicts, invalid confirmation values, caller mutation during cloud revalidation, stale local-presence confirmation, strict row validation, planner insert ordering, account preservation, exclusive transaction use, foreign-key-check rejection, and callback rollback. The CI Python SQLite integration fixture executes the production v14 schema and mirrors the restore executor's ordered DELETE/INSERT statements against a real SQLite engine, covering all 12 groups, planner foreign-key ordering, rollback, metadata preservation, and owner isolation. This validates the schema and SQL contract but does not invoke the TypeScript restore executor through the native Expo SQLite adapter. A device/native integration test remains required before enabling restore in production UI.
