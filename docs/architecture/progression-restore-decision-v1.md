# Progression restore decision policy (v1)

## Scope

This policy converts a read-only `CloudProgressionInspection` result into a typed decision for a future restore UI. It performs no reads or writes and does not itself authorize a restore.

## Decision table

| Cloud inspection | Local progression | Decision | Meaning |
| --- | --- | --- | --- |
| Snapshot missing | Any | `unavailable` | There is nothing to restore |
| Unsupported schema | Any | `blocked` | This app cannot safely interpret the cloud payload |
| Invalid v1 payload | Any | `blocked` | Validation failed; do not expose it as restorable |
| Valid v1 snapshot | Local account missing | `account_setup_required` | Fetch/confirm cloud account metadata and create the local account before restore |
| Valid v1 snapshot | Account exists, progression empty | `confirmation_required` | Offer restore into the empty account, but require explicit confirmation |
| Valid v1 snapshot | Progression non-empty | `confirmation_required` | Replacing local progression requires explicit overwrite confirmation |

## Invariants

- Missing, unsupported, or invalid cloud data never produces a restore candidate.
- A missing local account is not treated as an empty account. The snapshot alone does not contain account display metadata, so account setup is a prerequisite.
- Empty local progression is not permission to restore. The user must confirm.
- Non-empty local progression is never merged automatically. The only modeled action is an explicit replace decision; merge is not available in v1.
- Every candidate carries the cloud revision and update timestamp observed during inspection. A future write operation must re-read/revalidate the cloud revision or use a revision-bound conditional operation before applying it.
- No decision variant mutates local or cloud data.

## Not implemented by this task

- Account metadata fetch/create.
- Restore transaction or row mapper.
- Confirmation UI.
- Re-checking the cloud revision at apply time.
- Backup/rollback strategy and restore failure recovery.

These are prerequisites for a later restore executor. Do not wire this decision function directly to destructive SQLite operations.
