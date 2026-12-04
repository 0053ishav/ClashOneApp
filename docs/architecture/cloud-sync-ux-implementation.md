## Summary

Build the user-facing cloud-sync experience on top of the merged automatic progression sync infrastructure from PR #59.

This PR is intentionally separate from the infrastructure work. It will expose restore discovery and explicit restore consent, make revision conflicts resolvable without implicit overwrite, and give users an understandable backup status.

## Scope

- [ ] Verify automatic first-backup behavior end to end on Android, including existing non-empty villages and newly imported progression.
- [ ] Discover available cloud snapshots during onboarding and show a clear preview before any restore.
- [ ] Require explicit confirmation before applying a cloud snapshot; revalidate the cloud revision immediately before restore.
- [ ] Add conflict resolution that lets the user choose local or cloud state only after showing the current revisions and revalidating the selected source.
- [ ] Add owner-scoped backup status to account settings, including pending, backed up, retrying, and conflict states.
- [ ] Add Android end-to-end coverage for onboarding restore, confirmation cancellation, revision drift, account switching, offline recovery, and successful backup.

## Safety invariants

- Never use last-write-wins or silently merge snapshots.
- Never restore or overwrite local progression without explicit user confirmation.
- Never upload local progression over an unknown or changed cloud revision.
- Revalidate authenticated owner and cloud revision around every asynchronous restore/resolution operation.
- Preserve both versions when a conflict cannot be safely resolved.
- Do not report a backup as complete until the exact local generation is acknowledged.

## Validation

- [ ] ESLint
- [ ] TypeScript typecheck
- [ ] Jest unit/integration tests
- [ ] SQLite migration/restore fixture
- [ ] Android development build and end-to-end smoke test

## Implementation notes

PR #59 already provides SQLite v15 dirty-generation tracking, automatic owner-scoped uploads, persisted retry scheduling, cloud revision conflict detection, read-only cloud inspection, guarded transactional restore, and restore decision policy. This PR should integrate those domain services rather than duplicate sync logic.

