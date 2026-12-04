# Cloud Backup — Owner-Level Architecture and UX

## Product contract

A cloud backup belongs to the authenticated Clash One owner, not to an individual Clash of Clans player tag. One owner backup contains the complete set of linked villages and their progression under one monotonically increasing cloud revision.

- Clerk owner ID is the authorization boundary.
- Player tags identify village records nested inside the owner backup; they are not cloud backup owners.
- One local mutation in any village advances the same owner backup revision.
- Restore applies all cloud villages in one SQLite exclusive transaction.
- No last-write-wins and no automatic merge.
- The user must explicitly choose restore cloud, replace cloud with this device, or defer the decision.

This backup contains Clash One's locally imported progression and account metadata. It is not a copy of live Clash of Clans API data. The official API remains the source for supported live game/player data: https://developer.clashofclans.com/.

## Stage 1 — Safety foundations

SQLite v16 adds `restore_deferred` to the legacy per-village outbox so a deliberate decision to skip a restore is not misrepresented as a technical sync failure. Deferred village rows are excluded from automatic upload scheduling. Settings exposed backup status and explicit resolution controls.

Stage 1 was implemented on this branch, but its per-village onboarding restore flow has now been removed in favor of owner-level discovery.

## Stage 2 — Owner backup

### Cloud data model

Supabase migration `20261204120000_owner_progression_backups.sql` adds `owner_progression_backups`:

- Primary key: authenticated `owner_user_id`.
- One JSONB owner envelope containing all linked villages.
- Server-managed monotonic `revision`, incremented by a database trigger.
- RLS and grants bind reads/writes to `private.current_clerk_user_id()`.
- Client writes cannot choose owner ID or revision.

The payload format is `clash-one.owner-progression`, schema version 1. Each village contains player tag, account name, display color, Town Hall level, builder counts, and the canonical v1 progression snapshot. Nested village progression is validated by the existing snapshot validator.

### Local consistency and sync

SQLite v17 adds `owner_progression_backup_state`, a single per-owner cloud revision, retry state, conflict state, and restore deferral. Existing per-village dirty-generation rows remain the durable mutation outbox. Account insert/update/delete triggers now dirty the affected village so metadata and membership changes are included in the next owner snapshot.

The owner exporter captures account metadata and every village's canonical progression using one SQLite exclusive read transaction. The sync coordinator writes exactly one owner snapshot using create-only semantics for the first backup and compare-and-swap against the observed owner revision thereafter. A dirty village causes all linked villages to be captured; no per-village cloud snapshot writes are made by the new coordinator.

### Existing per-village backup migration

When no owner envelope exists, the client checks legacy `player_accounts` and per-village snapshots. It copies those cloud records into a new owner envelope without changing or deleting the legacy rows. It does not merge local device state into that migration. The new owner envelope is then presented for an explicit restore/keep-local decision. Unsupported or invalid legacy snapshots fail closed and are never overwritten.

### Authentication and login discovery

After the authenticated owner finishes local boot, owner backup discovery runs before the normal automatic sync scheduler. If a cloud owner backup exists without a matching local owner revision, the user is routed to the owner backup screen before automatic upload can run.

The Add Village flow only imports a village. It no longer discovers or restores cloud backups.

### Whole-owner restore

The owner backup screen shows all cloud villages and the local village count. The user can:

1. Restore all cloud villages — explicitly replaces the local linked-village set and progression. Local-only villages are removed. Every cloud village is restored in one SQLite exclusive transaction, and the local owner revision is committed in that same transaction.
2. Keep this device — explicitly replaces the cloud owner backup with every village on this device. The app checks that the local snapshot is not empty when the cloud contains progression, then uploads using the owner revision CAS.
3. Continue without restoring — persists an owner-level restore deferral and pauses all automatic uploads until the user later resolves the choice.

A stale cloud revision, invalid payload, unsupported schema, or failed transaction leaves the cloud backup untouched. The old per-village cloud rows remain available as migration source data; the new owner table is the active sync boundary.

### Settings

Settings reports one owner-wide status, revision, retry state, or paused decision. The management action opens the owner backup screen rather than showing village-specific restore controls.

## Safety invariants

- Never use last-write-wins or silently merge owner snapshots.
- Never upload over an unknown, changed, or unsupported owner revision.
- Revalidate authenticated owner context around asynchronous operations.
- Use a single cloud revision for all linked villages.
- Capture all local villages from one SQLite read transaction.
- Apply all restored villages and the local owner revision in one SQLite exclusive transaction.
- Keep local-only villages only when the user chooses the local device as source; a cloud restore explicitly replaces the linked-village set.
- A restore deferral pauses all villages, not just the active tag.
- Do not report upload success unless the server returns the committed owner revision and local dirty generations are acknowledged.
- Legacy per-village records are copied, not deleted, during format migration.

## Validation status

- [x] Added unit coverage for owner payload validation, owner discovery, legacy migration, CAS repository behavior, owner-wide export, owner-wide restore, and coordinator behavior.
- [x] Added SQLite v17 migration unit coverage and extended the real SQLite fixture.
- [ ] ESLint
- [ ] TypeScript typecheck
- [ ] Jest unit/integration tests
- [ ] Real SQLite migration fixture execution
- [ ] Android development build and end-to-end smoke test (new device restore, all villages, cancellation/defer, local replace, account switching, offline recovery, revision drift).
- [ ] Apply Supabase migration to development and verify RLS/CAS against two authenticated devices.

Keep PR #60 in draft until every automated check and Android validation item passes.
