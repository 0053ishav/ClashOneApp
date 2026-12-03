# Cloud Sync Path Audit

**Branch:** `feature/cloudsync`  
**Audit date:** 2026-12-01  
**Scope:** Task 1 — trace the existing local-to-cloud path before implementing sync.

## Executive finding

Cloud persistence is **prepared but not connected to the app's progression lifecycle**. The repository contains a Clerk-authenticated Supabase client, owner-scoped tables protected by RLS, and isolated repositories for player accounts and progression snapshots. However, code search finds no production call sites for `listPlayerAccounts`, `createPlayerAccount`, `deletePlayerAccount`, `getProgressionSnapshot`, or `saveProgressionSnapshot`; the only references to the snapshot write API are its own implementation and repository tests. The local SQLite/account and progression flows therefore remain the active source of truth.

This is not a retry problem or a missing Supabase table. The primary gap is the absence of an application-level orchestration boundary that connects local progression mutations/hydration to cloud reads and writes.

## Existing path

### Authentication and owner context

1. `app/_layout.tsx` reads Clerk auth/session state.
2. Its owner-installation effect calls `setAuthenticatedOwnerId(userId)` only when Clerk is loaded, signed in, and has an active session; sign-out/loading clears the context and resets account-store state.
3. The same layout wraps the app in `SupabaseProvider`.
4. `SupabaseProvider` creates a client only for a loaded, signed-in session with Supabase URL and publishable key configured.
5. `createClashOneSupabaseClient` supplies the current Clerk token through Supabase's `accessToken` callback. Supabase Auth session persistence is disabled; Clerk owns session lifecycle.
6. Local private repositories use `openAuthenticatedOwnerDatabase()`, which captures the branded owner capability, opens SQLite, and asserts that the same owner is still active.

### Local progression persistence

- `db/database.ts` opens `coc_tracker.db`, enables WAL and foreign keys, and caches the in-flight connection promise.
- `db/initDatabase.ts` serializes schema migration and applies the v14 owner-isolation migration.
- `services/accountService.ts` performs local SQLite account and progression writes (including account insert/update/delete, upgrade replacement, entity replacement, imported village snapshot replacement, and building-progress reads). These operations are owner-scoped and use transaction boundaries for multi-table replacement.
- The app bootstrap in `app/_layout.tsx` runs local database initialization, account hydration, active-account hydration, then background domain/reference-data work. The existing `syncProgression` call is in the background bootstrap alongside entity/reference-data synchronization; it is not a call to the Supabase snapshot repository.

### Cloud persistence primitives

- `supabase/migrations/20261128123857_initial_user_owned_progression.sql` creates `player_accounts` and `progression_snapshots`, with composite owner/player-tag keys, FK cascade, Clerk JWT subject ownership, forced RLS, and policies that constrain rows to the authenticated Clerk user.
- `supabase/migrations/20261128123916_grant_clerk_rls_identity_helper.sql` grants authenticated users access to the private identity helper.
- `services/supabase/playerAccountRepository.ts` exposes list/create/delete operations. It deliberately omits `owner_user_id` from inserts and relies on the JWT default and RLS.
- `services/supabase/progressionSnapshotRepository.ts` exposes read and write operations. Writes use create-only or compare-and-swap semantics against a server-managed revision; stale writes surface `ProgressionSnapshotConflictError`.
- `types/supabase.ts` models the two cloud tables and their relationship.
- Repository tests validate isolated Supabase query behavior and revision conflict policy, but do not prove application wiring.

## Exact gaps

| Area | Current state | Consequence |
|---|---|---|
| Account lifecycle | Cloud account repository exists but has no production caller | Local account create/delete is not mirrored to cloud |
| Snapshot read | Cloud snapshot reader exists but has no production caller | Sign-in/startup does not restore progression from cloud |
| Snapshot write | Revision-aware writer exists but has no production caller | Local progression changes are not uploaded |
| Local-to-cloud mapping | No production adapter/orchestrator found | Local SQLite schema is not mapped into the cloud JSON snapshot at an app boundary |
| Trigger points | No sync invocation found in account/import/upgrade lifecycle | Sync does not run after imports or progression mutations |
| Retry/outbox | No durable outbox or retry worker found in the v14 plan/current inspected files | Offline writes cannot be queued and replayed reliably |
| Conflict UX/policy | Repository detects stale revision but no app caller handles it | No user-visible conflict decision or safe merge path |
| Delete semantics | Cloud account delete API exists but no lifecycle wiring | Local deletion does not have a defined cloud tombstone/delete policy |
| Identity transition | Local owner context is installed/cleared; cloud client follows Clerk token | Identity primitives exist, but cloud sync orchestration must capture/revalidate owner identity around awaits |

## Important architectural constraint

Do not serialize the entire SQLite database blindly or push writes from individual UI components. The cloud schema stores one versioned progression aggregate per `(owner_user_id, player_tag)`; local SQLite is normalized across accounts, upgrades, entities, building progress, magic-item state, and preferences. A dedicated mapper and application service must define which local fields are part of the portable progression snapshot and which remain device/user preferences or public API cache.

The cloud owner ID must continue to come from the Clerk JWT and RLS. Never accept an owner ID from the client payload. Player tag is a Clash of Clans profile identifier, not an authorization identity.

## Recommended implementation sequence

1. Define and test a typed, versioned cloud snapshot domain contract and a deterministic mapper from local account/progression records.
2. Introduce an application-level sync service/port that captures the authenticated owner, reads local state, calls cloud repositories, and revalidates identity before applying results.
3. Wire a first safe vertical slice at explicit lifecycle boundaries (initial signed-in bootstrap and successful local import/save), while keeping local-first behavior.
4. Define create/update/delete and revision-conflict behavior before enabling bidirectional writes.
5. Add durable outbox/retry only after operation identity, idempotency, and conflict policy are explicit; do not disguise a transient in-memory queue as durable sync.
6. Add integration tests for owner changes during awaits, initial restore, first upload, stale revision, offline retry, duplicate operation, account deletion, and same player tag under different owners.

## Verification and confidence

- Inspected the CI workflow: pull requests targeting `main` run lint, TypeScript typecheck, Jest (including the real SQLite v14 migration test), Android fingerprint comparison, conditional Android debug build, and the aggregate `Required CI` job.
- Inspected the cloud repositories, provider/client, owner context/database boundary, local account service/database initialization, Supabase migrations/types, and app bootstrap.
- Searched production code for cloud repository method names. Search results only show repository definitions and tests; no production call sites were found.
- This is a source audit, not a claim that a device has successfully authenticated against a live Supabase project. No live Supabase request or Android device smoke test was performed.

## Task 1 outcome

**Audit complete.** The next implementation task should be the explicit local-to-cloud snapshot mapping and orchestration boundary. Do not add retries/outbox or silently change merge behavior until the snapshot contract and conflict policy are defined and tested.
