# User-Owned Progression Domain

**Status:** Proposed for Phase 1 implementation  
**Branch:** `feat/clerk-auth-integration`  
**Scope:** Local ownership boundary and cloud-sync-ready domain model

## Core invariant

A Clash One progression record belongs to a Clerk user, not to a Clash of Clans player tag.

A player tag identifies a game profile. It is not an authentication identity and is not a globally unique owner key. Two Clerk users may link the same player tag and maintain independent Clash One records for it.

## Domain model

- **ClerkUser** — authenticated application identity. The stable Clerk user ID is the owner key.
- **LinkedPlayerAccount** — a user's private link to a Clash of Clans player tag, including the user's display name, color, notification preference, and progression settings.
- **PlayerTag** — normalized Clash of Clans identifier (trimmed and uppercased); it is not an owner identifier.
- **ProgressionSnapshot** — the user's tracked village state: upgrades, entities, building progress, imported boosts, magic-item inventory, active effects, and usage events.
- **AccountPreferences** — user-owned settings associated with one linked player account, including builder/boost settings and selected/active account state.
- **PublicPlayerProfileCache** — cached data fetched from the official Clash of Clans API. This is public game-profile data keyed by normalized player tag and is not itself the source of ownership or private progression.
- **SyncOperation** — durable local outbox operation for a user-owned record, with operation ID, owner, aggregate key, mutation type, payload/version, and retry metadata. This is a later Phase 1 implementation step; it must not be conflated with the existing JSON import timestamp.

## Identity and relational keys

The local and cloud account identity is the composite:

`(owner_user_id, player_tag)`

The cloud `owner_user_id` is derived from the verified Clerk JWT subject by database policy. A client-provided owner ID is never trusted as authorization.

Every private child row carries both `owner_user_id` and `account_player_tag`, and references the parent account using a composite foreign key. Queries and mutations must always scope by the authenticated owner as well as the player tag.

Conceptual relationships:

```text
ClerkUser (owner_user_id)
  └── LinkedPlayerAccount (owner_user_id, player_tag)
       ├── Upgrade
       ├── Entity
       ├── BuildingProgress
       ├── MagicItemInventory
       ├── ActiveMagicEffect
       ├── ImportedBoostSnapshot
       ├── GoldPassSettings
       ├── ReEngagementBoostSettings
       └── MagicItemUsageEvent

PublicPlayerProfileCache (player_tag)  [shared, non-owner data]
SyncOutbox (owner_user_id, operation_id)
```

## Ownership classification

| Existing data | Classification | Ownership rule |
|---|---|---|
| `accounts` | Private | Clerk user + player tag |
| `upgrades`, `entities` | Private | Inherit composite account ownership |
| `building_progress` | Private | Inherit composite account ownership |
| `magic_item_inventory`, `active_magic_effects`, `magic_item_usage_events` | Private | Inherit composite account ownership |
| `imported_boosts`, `gold_pass_settings`, `re_engagement_boost_settings` | Private | Inherit composite account ownership |
| `player_profile_cache` | Public API cache | Shared by normalized player tag; never used to authorize access |
| Active account, profile preferences, widget selection, JSON sync timestamps | Private local preferences | Namespace by Clerk user ID and player tag |
| Entity/progression metadata manifests and CDN caches | Shared reference data | Remain global unless later evidence shows user edits are stored there |

## Application boundary rules

1. Obtain the active owner from the authenticated Clerk session at the application boundary.
2. Pass a typed owner context into account/progression repositories; do not read a global mutable user ID deep inside SQL helpers.
3. Repositories must require owner context for every private read, update, and delete.
4. Do not accept a bare player tag for a private data operation when owner context is absent.
5. Clear in-memory Zustand account state and user-scoped caches when the Clerk identity changes or signs out.
6. Keep public Clash of Clans API profile caching separate from private player-account preferences and progression.
7. Widget/background execution must use an explicitly established owner context. If no valid owner is available, it must not read or mutate private account data.

## Cloud authorization

Supabase is the persistence layer; Clerk remains the identity provider. Supabase Row Level Security must compare the row's `owner_user_id` with the authenticated JWT subject. The client must not be able to select or write another user's rows by changing a request parameter.

Official integration references:

- Clerk + Supabase: https://clerk.com/docs/guides/development/integrations/databases/supabase
- Supabase third-party Clerk auth: https://supabase.com/docs/guides/auth/third-party/clerk
- Expo + Clerk: https://docs.expo.dev/guides/using-clerk/
- Clash of Clans API: https://developer.clashofclans.com/
