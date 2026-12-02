# Progression snapshot export v1

## Scope

`exportLocalProgressionSnapshot(playerTag)` captures one local account into the v1 portable progression contract. It is read-only and does not contact Supabase, change local rows, create an outbox entry, or trigger automatic sync.

## Identity and authorization

- The authenticated owner capability is captured by `openAuthenticatedOwnerDatabase()`.
- The account existence check uses both `owner_user_id` and `player_tag`.
- Every progression query uses both keys.
- The owner capability is revalidated after all reads complete.
- The owner ID is never included in the serialized state. Supabase derives it from the Clerk JWT and enforces RLS.

## Exported tables

| Contract field | SQLite source | Stable ordering |
| --- | --- | --- |
| `structureInstances` | `structure_instances` | village, data ID, instance number, ID |
| `plannerPlans` | `planner_plans` | creation time, ID |
| `plannerPlanItems` | `planner_plan_items` | plan, user order, creation time, ID |
| `upgrades` | `upgrades` | start time, ID |
| `entities` | `entities` | type, data ID, ID |
| `buildingProgress` | `building_progress` | village, data ID, levels, ID |
| `magicItemInventory` | `magic_item_inventory` | item ID |
| `activeMagicEffects` | `active_magic_effects` | start time, ID |
| `magicItemUsageEvents` | `magic_item_usage_events` | used time, event ID |
| `importedBoosts` | `imported_boosts` | zero or one row |
| `goldPassSettings` | `gold_pass_settings` | zero or one row |
| `reEngagementBoostSettings` | `re_engagement_boost_settings` | zero or one row |

The exporter explicitly selects portable columns and aliases database snake_case fields to stable camelCase payload fields. SQLite `NULL` values are retained as JSON `null`; absent singleton rows become `null`. Collections always exist, including when empty.

## Excluded data

The export intentionally excludes account display metadata, notification preferences, active-account selection, device/widget caches, public Clash of Clans profile cache, auth credentials, owner IDs, and sync bookkeeping. Those values are not part of the progression aggregate.

## Capture metadata

- `stateSchemaVersion` is the contract constant `1` and is persisted separately in Supabase `state_schema_version`.
- `clientUpdatedAt` is an ISO-8601 UTC capture timestamp. It is diagnostic metadata, not a merge or last-write-wins clock.
- Array order is deterministic for equivalent local database contents.

## Validation boundary

The exporter relies on typed SQLite result shapes and explicit column selection. It currently does not transform legacy JSON text columns such as planner `lane_json` or crafted-module-level snapshots; those are preserved as stored strings. A future schema version must define any structural conversion rather than silently changing v1 semantics.

## Not implemented

This task does not upload snapshots, create or update cloud accounts, reconcile cloud/local state, restore cloud data, schedule retries, or wire the exporter into app lifecycle/UI.