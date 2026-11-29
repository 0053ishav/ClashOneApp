# Local SQLite User-Isolation Migration Plan

**Status:** v14 migration implemented and SQLite-tested; do not ship until owner-scoped repositories, auth-boundary isolation, and explicit legacy claim flow are complete  
**Current schema:** v13  
**Target schema:** v14 ownership boundary  
**Database:** `coc_tracker.db`

## Current-state findings

The current schema uses `accounts.player_tag` as the primary key. Child tables reference `accounts(player_tag)` through `account_player_tag`. Some one-to-one tables also use `account_player_tag` as their primary key. This makes a player tag globally unique inside one installation and prevents two local users from independently linking the same tag.

Current private account-scoped tables:

- `accounts`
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

## Target local schema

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

## MMKV isolation plan

Classify keys before changing them:

- User-scoped: active player tag, saved player profiles/preferences, widget-selected player tag, per-player JSON import timestamps, and any user-specific dismissal/notification settings.
- Shared: CDN entity/progression metadata, remote configuration, and other immutable/reference caches.
- Public API cache: player profile API response cache may remain shared by player tag if its payload is strictly public and contains no user preferences.

Introduce typed key builders that require `ownerUserId` for private keys, e.g. `user:<clerkUserId>:active-account` and `user:<clerkUserId>:player-profile:<playerTag>`. Migrate legacy MMKV values into the same quarantined legacy namespace; do not copy them into a signed-in user's namespace without the explicit claim flow. Clear Zustand state and user-scoped in-memory caches on identity changes and sign-out.

## Repository/API migration sequence

1. Add explicit `ClerkUserId`, `PlayerTag`, and `UserAccountKey` domain types.
2. Make the active authenticated owner an explicit input to account/progression repository methods.
3. Update all SQL reads, writes, deletes, joins, and transactions to filter by owner.
4. Update account switch, import/reset/delete flows and all consumers.
5. Namespace private MMKV keys and invalidate user-scoped Zustand state at auth boundaries.
6. Add migration and repository integration tests using real SQLite.
7. Only after local ownership is correct, implement Supabase tables/RLS and the durable sync outbox.

## Required migration tests

- Upgrade an empty v13 database to v14.
- Upgrade a populated v13 fixture containing rows in every private table; assert exact row preservation.
- Assert all legacy rows use the legacy marker and are invisible to authenticated repositories before claim.
- Claim legacy data for one Clerk user and assert every parent/child row moves atomically.
- Assert a second Clerk user cannot read, update, or delete the first user's records.
- Assert two users can link the same player tag and have different upgrades/settings.
- Assert foreign keys cascade only within the same owner and player tag.
- Inject a failure mid-migration; assert rollback, unchanged v13 data, and successful retry.
- Assert repeated migration and repeated claim are idempotent.
- Assert no user-scoped MMKV key is read by another user after identity switching/sign-out.

## Stop conditions

Do not proceed to sync-engine work until v14 migration, owner-scoped repositories, auth-boundary cache isolation, real SQLite migration tests, Jest, lint, and TypeScript checks pass. Do not add Supabase credentials or client code to the app until the local ownership boundary is proven.
