# Progression Sync Contract (v1)

**Status:** Defined; v1 local export and payload-shape validation implemented.  
**Branch:** `feature/cloudsync`

## 1. Aggregate identity and authorization

A cloud snapshot represents exactly one Clash of Clans village:

`(owner_user_id, player_tag)`

- `owner_user_id` is the authenticated Clerk subject. The app obtains it from the installed authenticated owner context; PostgreSQL derives it from the Clerk JWT and RLS enforces it.
- `player_tag` is the Clash of Clans player profile identifier. It is not an authorization identity.
- The pair is the aggregate's identity. The same player tag under two different Clerk users represents two separate records.
- The client must never put `owner_user_id` in snapshot JSON or supply it to repository inserts. Do not trust account metadata or a player tag to establish ownership.
- An async sync operation captures both values at its start and must revalidate the exact owner context before applying local writes after an await.

The runtime type is `ProgressionSyncScope` in `services/sync/progressionSyncContract.ts`. It is operation context, not serialized state.

## 2. Snapshot envelope and version

The existing `progression_snapshots` row is the envelope:

| Column | Contract |
|---|---|
| `owner_user_id` | Server-derived Clerk subject; protected by RLS |
| `player_tag` | Normalized Clash player tag; part of composite key |
| `state` | Complete `ProgressionSnapshotStateV1` JSON payload |
| `state_schema_version` | Integer schema version; v1 is `1` |
| `revision` | Server-managed monotonically increasing revision |
| `client_updated_at` | Client capture timestamp, ISO-8601 UTC |
| `created_at` | Server creation timestamp |
| `updated_at` | Server update timestamp |

The format discriminator is `clash-one.progression`. The payload version is stored in the existing `state_schema_version` column, not duplicated inside JSON. The current version constant is `PROGRESSION_SNAPSHOT_SCHEMA_VERSION = 1`.

A snapshot is a complete aggregate, not a patch. Every collection is present. An empty array means the collection is intentionally empty; it must not be interpreted as “not loaded” or “leave cloud values unchanged”. Optional singleton account settings use explicit `null` when no row exists.

## 3. Supported v1 state

The v1 payload includes the portable, per-account progression data represented by the current owner-scoped local schema:

| Payload field | Local source |
|---|---|
| `structureInstances` | `structure_instances` |
| `plannerPlans` | `planner_plans` |
| `plannerPlanItems` | `planner_plan_items` |
| `upgrades` | `upgrades` |
| `entities` | `entities` |
| `buildingProgress` | `building_progress` |
| `magicItemInventory` | `magic_item_inventory` |
| `activeMagicEffects` | `active_magic_effects` |
| `magicItemUsageEvents` | `magic_item_usage_events` |
| `importedBoosts` | `imported_boosts` (zero or one row) |
| `goldPassSettings` | `gold_pass_settings` (zero or one row) |
| `reEngagementBoostSettings` | `re_engagement_boost_settings` (zero or one row) |

The following are intentionally outside the v1 snapshot:
- Account display metadata (`account_name`, `display_color`) lives in `player_accounts`.
- Local notification preference, active-account selection, widget preferences, last JSON import time, and device-only caches.
- Public Clash of Clans API profile/cache data. It can be fetched again and is not user-authored progression.
- Authentication credentials, Clerk tokens, Supabase session material, owner IDs, sync state, and retry/outbox bookkeeping.

The snapshot payload is a domain contract, not a dump of SQLite tables. `services/sync/progressionSnapshotExporter.ts` explicitly selects and aliases portable columns; it does not serialize whole tables or leak owner/local-only columns. `services/sync/progressionSnapshotValidation.ts` validates the envelope format, required collections, nullable singleton objects, and JSON-safe values. Row-level domain decoding remains intentionally deferred; JSON text fields retain their stored string representation in v1.

## 4. Revision and write semantics

- A new cloud snapshot uses create-only semantics: `expectedRevision = null`.
- An existing snapshot update uses compare-and-swap: update only when the stored revision equals the revision last read by this device.
- The database owns revision increments. The client never chooses or increments the persisted revision.
- A missing row after a failed create, or a zero-row compare-and-swap update, is a conflict candidate. Fetch the current cloud revision and surface an explicit conflict; never silently retry with the newer revision.
- A successful write returns the canonical row and its new revision. That revision becomes the base for the next write.
- `client_updated_at` is diagnostic provenance only. It is not a last-write-wins clock and does not override revision checks.
- No automatic merge or last-write-wins policy is defined in v1. A conflict preserves the local copy and cloud copy until a deliberate resolution flow is implemented.

## 5. Timestamp rules

All timestamps in the cloud contract are ISO-8601 UTC strings.
- `client_updated_at`: when the local snapshot was captured for upload.
- `created_at`: server timestamp for initial row creation.
- `updated_at`: server timestamp for the latest accepted cloud write.
- Local domain timestamps that are part of progression records retain their existing meaning and units in the payload; the mapper must not reinterpret milliseconds, seconds, or durations.

Timestamps are useful for diagnostics and display. Revision is the concurrency authority.

## 6. Sync state model

Sync state is maintained per `ProgressionSyncScope`, outside the snapshot payload:

| State | Meaning |
|---|---|
| `idle` | No known unsynced local changes and no operation in flight |
| `pending` | Local progression changed and needs upload |
| `syncing` | One upload/restore operation is in flight |
| `synced` | Latest known local snapshot is acknowledged at the given cloud revision |
| `retryable_failure` | Transient failure; retry is eligible at/after `retryAt` |
| `conflict` | Cloud revision diverged; automatic overwrite is forbidden |

Allowed flow:

```text
idle -> pending -> syncing -> synced
                         |-> retryable_failure -> pending
                         |-> conflict
```

A local mutation during an in-flight operation must leave the aggregate pending once that operation settles; the older in-flight snapshot cannot mark newer local state as synced. Retry policy and durable queue storage are intentionally not implemented by this contract task.

## 7. Restore and safety invariants

1. Local data remains authoritative until an explicit restore decision is made.
2. A missing cloud snapshot may be initialized from local data using create-only semantics.
3. A cloud snapshot must not overwrite non-empty local progression without an explicit deterministic decision. The upload/restore task must define and test that decision before wiring bootstrap.
4. Wrong-owner data is rejected before local application. The owner identity comes from the active Clerk session, never from the snapshot body.
5. Unknown future schema versions are not deserialized as v1. Older supported versions require an explicit migration before application.
6. No last-write-wins merge is permitted.
7. The snapshot is one complete per-player aggregate; writes must not mix rows from different players or owners.

## 8. Implementation boundaries

- `services/sync/progressionSyncContract.ts`: domain contract types and state model only.
- `services/sync/progressionSnapshotExporter.ts`: read-only owner-scoped SQLite export with deterministic ordering.
- `services/sync/progressionSnapshotValidation.ts`: runtime validation at the snapshot serialization boundary.
- Supabase repositories: persistence and revision compare-and-swap only.
- Sync application service (later task): orchestrates scope capture, local reads/writes, cloud repository calls, and state transitions.
- UI: observes sync state; it does not serialize data or make direct Supabase calls.

No retry worker, merge engine, bootstrap wiring, cloud upload, or runtime sync lifecycle is introduced by the contract/export tasks.
