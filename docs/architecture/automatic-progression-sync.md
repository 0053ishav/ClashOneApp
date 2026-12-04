# Automatic Progression Sync

**Branch:** `feature/automatic-progression-sync`  
**Status:** Infrastructure implementation; validation required before release.

## Product contract

Clash One automatically backs up locally tracked progression for the authenticated Clerk owner and player tag. Normal uploads are invisible. A cloud snapshot that cannot safely be reconciled pauses automatic upload; the app must not guess which device wins.

The portable payload and revision/CAS writer remain owned by the v1 snapshot foundation in PR #56. This feature adds durable local scheduling and orchestration around those services.

## Change detection and durable state

SQLite migration v15 creates `progression_sync_state`, keyed by `(owner_user_id, player_tag)`. It stores:

- `generation` and `synced_generation` — monotonic local mutation generation and the last generation acknowledged by cloud.
- `cloud_revision` — last cloud revision this device successfully wrote or explicitly restored.
- `dirty_at_ms`, `last_synced_at_ms`, `retry_count`, `retry_at_ms`, `error_code`, and `conflict_revision`.

SQLite insert/update/delete triggers cover all twelve collections in `ProgressionSnapshotStateV1`. Trigger writes share the originating transaction, so a rollback cannot leave a dirty marker for a mutation that did not commit. Existing non-empty villages are seeded dirty during migration so upgrading an existing installation schedules its first backup. Empty villages are not seeded, avoiding create-only empty snapshots.

The database change listener observes progression-table writes on the app database connection and schedules a debounced pass. Expo documents these as SQLite update-hook events, not transaction-commit notifications; events can occur before commit and can be emitted for work later rolled back. The coordinator therefore re-queries durable dirty state and the snapshot exporter captures a separate exclusive read transaction. If a write transaction is still active, the separate read may fail with a lock/busy error and is retried. The listener is only a wake-up signal, not the source of truth. If the process dies before the timer runs, foreground startup finds the pending row again. Do not assume this listener observes writes from another connection or process; current local progression mutation paths use the app database connection, while the separate-connection restore path marks its generation clean inside its own transaction.

## Coordinator behavior

The coordinator is serialized within the JS runtime and processes pending villages for the currently authenticated Clerk owner only.

1. It reads the local dirty generation and performs an authenticated cloud inspection. A successful inspection doubles as the online/authentication gate; network, token, or server errors are persisted as retryable failures.
2. If cloud has no snapshot and local progression is non-empty, it performs the existing create-only upload (`expectedRevision: null`).
3. If a cloud snapshot exists but this device has no recorded cloud revision, automatic upload pauses as a conflict. This is the new-device/unknown-baseline case; restore must be an explicit user action.
4. If a local cloud revision exists, it must exactly match the inspected cloud revision before the existing CAS writer is called.
5. A cloud revision race is a conflict, never last-write-wins.
6. Failures use persisted exponential backoff from 5 seconds up to 6 hours. The coordinator returns the earliest retry deadline and the app schedules a wake-up for that time; foreground re-entry also retries due work.
7. Only the generation captured before export is marked synced. A newer generation written during upload remains pending and gets another pass.

## Destructive-state protection

A local aggregate with no progression rows is never automatically uploaded over an existing cloud snapshot. It is paused as a conflict instead. This prevents an account reset, bulk clear, or partial import from silently replacing a populated cloud backup with an empty snapshot.

Restore writes also fire progression triggers. The restore service therefore records the restored cloud revision and consumes the resulting dirty generation in the same exclusive SQLite transaction. A successful restore does not trigger an immediate redundant upload.

## Lifecycle

- After authenticated boot, the app checks pending work.
- SQLite progression-table change notifications schedule a 1.5-second debounce while foregrounded.
- Returning to foreground immediately checks pending work.
- Moving to background attempts a best-effort flush. Android may terminate the process; correctness does not depend on this flush because dirty state is durable.

There is no periodic polling loop. If network access is unavailable, the authenticated inspection/upload fails and records a retry time. The next foreground entry retries due work.

## Security and ownership

- Every local query/update uses `openAuthenticatedOwnerDatabase()` and revalidates the captured owner capability after awaits.
- Cloud access uses the Clerk-authenticated Supabase client and existing RLS policies. Owner ID is never supplied in snapshot JSON.
- A user switch invalidates the prior owner context; the in-flight worker cannot continue and write under the next owner.
- Account deletion removes sync metadata after progression-table cascades finish, so delete triggers cannot leave orphaned dirty records.
- Each Supabase client token callback is bound to the Clerk user ID that created it. A stale client fails closed if Clerk changes users before the callback returns a token.
- No merge or last-write-wins behavior is introduced.

## Scope not included

- Conflict-resolution UI and explicit "keep this device" / "restore from cloud" actions.
- Background execution guarantees after the OS terminates the process.
- A user-facing sync status indicator.
- Automatic deletion propagation for an intentionally deleted village.

Those require dedicated product and confirmation flows. They must not be inferred from a generic dirty marker.

## Validation

Run before merge:

```sh
npm run typecheck
npm test -- --runInBand
npm run lint
```

The new migration, coordinator, and restore-generation behavior must be exercised on an Android development build before release. A source-level Jest mock is not a substitute for validating Expo SQLite trigger/change-listener behavior on device.

## References

- [Clash of Clans Developer API](https://developer.clashofclans.com/) — official game API reference. It is not used as a source for app-private planner or Magic Item simulation state.
- [Expo SDK 54 SQLite documentation](https://docs.expo.dev/versions/v54.0.0/sdk/sqlite/) — database initialization, transactions, and change listeners. The update-hook limitations are important to this design.
- [PR #56 — progression snapshot backup and restore foundation](https://github.com/0053ishav/ClashOneApp/pull/56)
