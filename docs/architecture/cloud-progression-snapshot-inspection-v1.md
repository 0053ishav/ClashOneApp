# Cloud progression snapshot inspection (v1)

## Purpose

Provide a read-only decision input for a future restore flow. This task adds cloud snapshot inspection only; it does not restore, merge, overwrite, or mutate local progression.

## Inspection result

`inspectCloudProgressionSnapshot({ client, playerTag })` returns one of:

- `not_found`: no cloud snapshot exists for the owner and player tag.
- `unsupported_schema`: the database schema version is older or newer than this app's supported v1.
- `invalid_snapshot`: the row claims v1 but its payload fails the v1 runtime validator.
- `available`: the snapshot is v1 and passed validation.

Every result also reports local progression presence:

- `account_missing`: this device has no local account row for the tag.
- `empty`: the local account exists, but all 12 v1 progression groups have no rows.
- `non_empty`: at least one v1 progression group has local rows.

The inspection checks all collections and singleton tables included in the v1 aggregate: structure instances, planner plans/items, upgrades, entities, building progress, magic-item inventory, active magic effects, magic-item usage events, imported boosts, Gold Pass settings, and re-engagement boost settings.

## Safety guarantees

- Owner identity is captured from the authenticated Clerk context; it is not supplied as an input.
- SQLite reads are filtered by both owner ID and player tag.
- Owner context is revalidated after local and cloud reads.
- Cloud access goes through the existing RLS-protected snapshot repository.
- A schema version mismatch is not parsed as v1.
- A malformed v1 payload is not returned as available state.
- No local writes occur. A non-empty local account remains untouched.
- The caller must not interpret `available` as permission to restore.

## Restore policy still required

This inspection is not a restore decision engine. Before implementing restore, define and test explicit user choices for at least:

1. Local account missing and supported cloud snapshot available.
2. Local account exists but progression is empty.
3. Local progression is non-empty and cloud snapshot is available.
4. Cloud snapshot is missing.
5. Cloud schema is unsupported or payload is invalid.

No automatic last-write-wins, implicit merge, or overwrite is permitted. Restore should be a separate explicit operation with transactional local writes and owner revalidation.
