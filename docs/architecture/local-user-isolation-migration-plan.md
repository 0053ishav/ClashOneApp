# Local SQLite User-Isolation Migration Plan

**Status:** v14 migration, owner-scoped local repositories, Clerk-bound owner context, MMKV/Zustand isolation, and headless widget fail-closed behavior implemented. The explicit legacy claim flow and Android device smoke tests remain pending; this is not release-ready.  
**Current schema:** v14  
**Target schema:** v14 ownership boundary  
**Database:** `coc_tracker.db`

## Pre-v14 findings

The current schema uses `accounts.player_tag` as the primary key. Child tables reference `accounts(player_tag)` through `account_player_tag`. Some one-to-one tables also use `account_player_tag` as their primary key. This makes a player tag globally unique inside one installation and prevents two local users from independently linking the same tag.

Current private account-scoped tables:

- `accounts`
- `structure_instances`
- `planner_plans`
- `upgrades`
- `entities`
- `magic_item_inventory`
- `active_magic_effects`
- `imported_boosts`
- `gold_pass_settings`
- `re_engagement_boost_settings`
- `building_progress`
- `magic_item_usage_events`

`player_profile_cache` is different: it caches public Clash of Clans API profile data by player tag. Keep it shared and keyed by normalized player tag; do not mistake this cache for a user's private progression.

MMKV currently stores active account, player profiles, widget preferences, and JSON sync timestamps under installation-global keys. These values can leak across Clerk sessions unless their private keys are namespaced by Clerk user ID. Shared CDN/reference-data keys should remain global.

## v13 planner/structure schema reconciliation

The v14 ownership migration requires three v13 tables: `structure_instances`,
`planner_plans`, and `planner_plan_items`. Historical production bootstrap
code did not consistently create these tables, while the v14 migration and its
original SQLite fixture assumed they were present.

Before checking or applying v14 ownership migration, `initDatabase` now calls
`ensureV13PlannerSchema`:

- If all three tables exist, it leaves them and their rows untouched.
- If one or more are missing and `accounts` is still a legacy schema, it
  creates the missing tables idempotently with the v13 columns, checks, and
  foreign-key relationships.
- If `accounts` is already owner-scoped but one or more required tables are
  missing, initialization fails closed. It does not create empty owner tables
  that could mask lost v14 progression data.

The real-SQLite migration fixture now uses the production bootstrap DDL instead
of maintaining separate test-only definitions. This exercises the bootstrap
and ownership migration against the same schema contract.

## Implemented v14 local schema

1. Add non-null `owner_user_id TEXT` to every private account-scoped table.
2. Change `accounts` identity to composite primary key `(owner_user_id, player_tag)`.
3. Add the owner to each child table and use composite foreign keys:
   `(owner_user_id, account_player_tag) REFERENCES accounts(owner_user_id, player_tag) ON DELETE CASCADE`.
4. Make child row identity owner-scoped. Use composite primary keys/unique constraints that include `owner_user_id` and `account_player_tag` rather than relying on a player tag or a globally scoped row ID.
5. Recreate indexes with `owner_user_id` as the leading filter column for private queries.
6. Keep `player_profile_cache(player_tag)`, `schema_version`, and shared CDN metadata outside the user-owned partition.
7. Add a durable `sync_outbox` table keyed by owner and operation ID in the sync-engine step, not as a substitute for the ownership migration.

## Legacy-data handling

Existing v13 rows have no authenticated owner. The migration must not silently assign them to whichever Clerk user happens to sign in first.

- During v14 schema migration, assign existing private rows to a reserved, non-authenticatable owner marker such as `__legacy_unclaimed__`.
- Do not expose rows under that marker through normal account repositories.
- After authentication, offer a one-time, explicit local-data claim/import flow. The claim operation runs transactionally and transfers the legacy account and all child rows to the currently authenticated Clerk user.
- If the target user already has the same player tag, do not overwrite or merge silently. Surface a conflict and define a tested merge/keep-both policy before allowing the claim to complete.
- If the user declines, leave the legacy rows quarantined and recoverable. Sign-out or a second user's sign-in must never make those rows visible.
- Make the claim idempotent and record its completion so it cannot be replayed for another user.

## Migration mechanics

SQLite cannot change a table's primary key or foreign-key target using a simple `ALTER TABLE`. Rebuild the affected tables in a controlled migration:

1. Run preflight checks: current schema version, table/column inventory, row counts, foreign-key check, and backup/export availability.
2. Disable foreign-key enforcement before opening the migration transaction (never attempt to toggle it in the middle of a transaction).
3. Begin one transaction.
4. Create replacement tables with owner-aware primary keys and composite foreign keys.
5. Copy every v13 column and row without changing domain values; set `owner_user_id` to the legacy marker for private rows.
6. Drop old child tables before the old `accounts` table; rename replacement tables into place.
7. Recreate indexes and validate row counts, uniqueness, and foreign-key relationships.
8. Update schema version to 14 only after all validation succeeds; commit.
9. Re-enable foreign keys and run `PRAGMA foreign_key_check`.
10. On any failure, roll back; do not mark v14 complete. The migration must be safe to retry.

The exact table definitions and copy column lists must be generated from the actual v13 schema and tested against a real SQLite database, not only string-matched mocks.

## MMKV isolation status

The following private values are now namespaced by the current Clerk owner: active village, saved player profiles, widget preferences, JSON import timestamps, widget caches, notification preferences, banner dismissals, and local feature votes. Shared CDN/progression metadata, remote configuration, and the public player-profile API cache remain global.

The Clerk owner ID is held only in the active JavaScript runtime and is never persisted as a reusable authorization context. Android headless widget tasks have no Clerk provider, so they must not open SQLite or read private repositories. A headless update without an authenticated owner leaves the existing widget rendering untouched; a newly added widget receives the signed-out placeholder. Foreground authenticated widget updates render fresh private data, and sign-out emits a widget update to clear the previous owner's display.

Legacy installation-global MMKV keys are deliberately ignored rather than copied into the first user's namespace. The explicit claim/recovery flow must decide whether and how to transfer those values.

Classify any future keys before adding them:

- User-scoped: active player tag, saved player profiles/preferences, widget-selected player tag, per-player JSON import timestamps, and any user-specific dismissal/notification settings.
- Shared: CDN entity/progression metadata, remote configuration, and other immutable/reference caches.
- Public API cache: player profile API response cache may remain shared by player tag if its payload is strictly public and contains no user preferences.

Introduce typed key builders that require `ownerUserId` for private keys, e.g. `user:<clerkUserId>:active-account` and `user:<clerkUserId>:player-profile:<playerTag>`. Migrate legacy MMKV values into the same quarantined legacy namespace; do not copy them into a signed-in user's namespace without the explicit claim flow. Clear Zustand state and user-scoped in-memory caches on identity changes and sign-out.

## Repository/API migration status

1. `ClerkUserId`, `PlayerTag`, and `UserAccountKey` domain types exist in `types/identity.ts`.
2. The foreground app installs the owner context from the Clerk session. Private local repositories and background tasks fail closed without that in-memory context. A headless widget task never restores an owner from MMKV.
3. Account, upgrade, entity, building-progress, magic-item, Gold Pass, re-engagement, imported-boost, and usage-event SQL operations are owner-scoped. Inserts include the owner and deletes/updates include it in their predicates.
4. Account switching, JSON import, reset/delete, and account-state hydration are guarded against owner changes. Zustand private state is reset before the new session renders.
5. Private MMKV keys are owner-namespaced; public API cache and shared reference data remain global.
6. Jest covers repository owner predicates, state reset, and MMKV isolation. The real SQLite v14 migration test covers populated-table preservation, same-tag multi-owner rows, composite foreign keys, owner-scoped cascades, rollback, and retry.
7. Supabase owner tables and RLS are already part of the branch. The durable sync outbox and conflict-resolution engine have not started.

## Verification status and remaining tests

- **Passed:** empty and populated v13-to-v14 migration fixtures, including row preservation across all private tables.
- **Passed:** same player tag and child IDs can exist under different owners; composite foreign keys and owner-scoped cascades prevent cross-owner linkage.
- **Passed:** injected migration failure rolls back and a retry succeeds.
- **Passed:** Jest owner-context, account repository, state-reset, and MMKV namespace tests.
- **Pending:** authenticated legacy claim transfers parent and every child row atomically.
- **Pending:** repeated claim/idempotency and conflict behavior for a target owner that already has the same player tag.
- **Pending:** Android device/emulator smoke tests for owner switching, widget refresh, notifications, sign-out, and sign-in as a second user.

## Stop conditions

Do not ship the multi-user feature until the explicit legacy claim/recovery flow is implemented and tested, and Android widget/notification behavior is smoke-tested across sign-out and owner changes. Do not begin the sync outbox/conflict-resolution implementation until the local ownership boundary and legacy claim policy are complete. Supabase schema/RLS are already present; production synchronization is not yet enabled.
