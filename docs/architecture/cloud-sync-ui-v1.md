# Authenticated cloud sync and restore UI v1

## Goal

Expose the existing progression snapshot upload, inspection, restore-decision, and restore services through an authenticated app flow. The UI is an orchestration/presentation layer; it must not duplicate snapshot validation, local-presence queries, owner checks, revision checks, or SQLite writes.

## Placement

Add a focused Cloud Sync section to the existing Settings screen, adjacent to the authenticated Clerk account section. Keep the screen composition in `app/(tabs)/settings.tsx` and place reusable UI/state orchestration in `components/settings/`. Reuse the existing optional authenticated Supabase client provider and active player tag from the account store.

## User-visible states

| State | UI behavior |
|---|---|
| Clerk session loading / signed out | Do not expose upload or restore actions. Explain that sign-in is required. |
| Supabase client unavailable | Show a configuration/unavailable state; do not attempt cloud operations. |
| No active player tag | Disable actions and ask the user to select or add a village. |
| Inspection loading | Show a loading state and prevent duplicate requests. |
| No cloud snapshot | Show that no backup exists for this player tag; offer an explicit first backup. |
| Cloud snapshot available + local progression empty | Show cloud revision, schema version, cloud updated time, and empty local status. Offer restore only after explicit confirmation. |
| Cloud snapshot available + local progression non-empty | Show cloud revision and local data presence. Warn that restore replaces local progression; require destructive explicit confirmation. Merge is not available. |
| Local account missing | Block restore. Direct the user to create/select the local account first; do not synthesize account metadata from the snapshot. |
| Unsupported schema / invalid snapshot | Block restore and explain that this app cannot safely restore this snapshot. |
| Revision changed during restore | Do not apply a newer snapshot. Re-inspect, show the new revision/state, and require a fresh user decision. |
| Auth owner changes while a request is in flight | Drop stale UI results and surface a sign-in/session-change message. Never show one owner's result in another owner's session. |
| Upload conflict | Preserve local data, re-inspect the cloud revision, and require an explicit new upload decision. Never silently retry with the latest revision. |

## Operation rules

### Inspect

- Run `inspectCloudProgressionSnapshot({ client, playerTag })` for the active player tag.
- Convert the inspection using `decideProgressionRestore(inspection)`.
- Treat inspection as read-only. `available` is not permission to restore.
- Bind every async result to both the requested player tag and the authenticated Clerk owner/session. Ignore stale results after account or owner changes.

### Upload

- Use `syncLocalProgressionToCloud({ client, playerTag, expectedRevision })`.
- For a first backup, pass `expectedRevision: null` (create-only) only after inspection confirms no cloud snapshot.
- For an existing cloud snapshot, pass the exact revision the user reviewed. Require an explicit user action to overwrite/update against that revision.
- Surface a revision conflict without automatically fetching the latest revision and retrying.
- Upload must be a deliberate user action in this milestone; no background sync or retry queue is introduced here.

### Restore

- Only offer restore for a valid, supported cloud snapshot and an existing local account.
- Empty local progression requires `restore_into_empty_local_account`.
- Non-empty local progression requires `replace_existing_local_progression` and a destructive confirmation that clearly states local progression will be replaced.
- Pass the exact inspected cloud revision and the exact inspected candidate state to `restoreCloudProgressionSnapshot`.
- If the service reports a revision conflict or stale local-presence confirmation, re-inspect and require a fresh confirmation. Do not automatically retry.
- Never offer merge; never use last-write-wins.
- Do not create missing local account metadata as part of restore.

## Data and architecture boundaries

- Clerk remains the identity authority. The authenticated owner ID is runtime context and must not be supplied by the UI or serialized into snapshot data.
- The Clash of Clans player tag selects a village aggregate; it is not an authorization identity.
- The official Clash of Clans API supplies public player/profile data, not Clash One's complete locally tracked upgrade timers, planner rows, or magic-item history. Cloud sync must use the existing Clash One progression snapshot contract for that local state. Reference: https://developer.clashofclans.com/
- UI components call the existing sync services and render typed results. They do not query SQLite/Supabase directly or implement restore policy.
- Do not introduce automatic synchronization, a durable outbox, bounded retry, merge, or conflict-resolution UX beyond safe reinspection in this PR.

## Acceptance criteria

- [ ] Authenticated Settings flow exposes inspection, explicit upload, and restore actions for the active player tag.
- [ ] Cloud revision, schema version, cloud updated time, and local progression presence are visible before a destructive action.
- [ ] Missing cloud snapshot, missing local account, empty local progression, non-empty local progression, unsupported schema, and invalid payload have distinct UI states.
- [ ] Restore into an empty account and replacement of existing progression require distinct explicit confirmations.
- [ ] Restore passes the exact inspected revision and candidate; stale revisions/local state require reinspection and fresh confirmation.
- [ ] Account/tag switches and sign-out invalidate stale async UI results.
- [ ] Upload create-only and compare-and-swap semantics are preserved; conflicts never silently retry.
- [ ] Unit/component tests cover loading, success, empty, blocked, conflict, confirmation, and stale-request/account-switch behavior.
- [ ] `npm run typecheck`, `npm run lint`, and `npm test -- --runInBand` pass.
- [ ] Android development build smoke test covers Settings, upload, inspection, restore confirmation, and account switching.

## Out of scope

- Background sync, outbox, retry/backoff, and automatic scheduling.
- Automatic conflict resolution, merge, or last-write-wins.
- Creating local account metadata during restore.
- Any claim that public Clash of Clans API data is a substitute for locally tracked progression.
