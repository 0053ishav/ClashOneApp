# Cloud sync native validation runbook

## Purpose

Validate the Expo SDK 54 / `expo-sqlite` runtime on Android before any cloud restore UI or lifecycle wiring is enabled.

This runbook separates two gates that must not be conflated:

1. **Android app/runtime smoke test** — proves the development build installs, launches, initializes SQLite, and completes the app's database migrations.
2. **Native restore integration test** — proves the TypeScript restore executor itself runs against the native Expo SQLite adapter and verifies rollback, foreign keys, and owner isolation.

Passing gate 1 does **not** pass gate 2.

## Safety rules

- Use a development build and a disposable/test account. Do not test restore against the only copy of valuable progression.
- Do not manually edit the production app database.
- Do not invoke `restoreCloudProgressionSnapshot` from a temporary UI or console with guessed input.
- Do not enable restore UI, automatic sync, background retries, or merge behavior as part of this smoke test.
- Preserve the exact device logs and build variant when reporting results.

## Gate 1 — Android runtime smoke test

### Before launch

Record:
- Git commit: `482c443` or the newer commit containing this runbook.
- Build variant: development.
- Android device model and Android version.
- Whether this is a fresh install or an upgrade over an existing development install.

Build/install using the repository's configured development workflow:

```bash
npm run android:dev
```

If the native development build is already installed, start the Metro development server with:

```bash
npm run start:dev
```

### Checks

1. Confirm the app installs and launches without a native module or SQLite initialization error.
2. Sign in with a test account.
3. Open an existing local player account, or create a disposable test account through the normal app flow.
4. Confirm the player profile and progression screens load.
5. Navigate away and return; confirm local progression remains visible.
6. Force-close and relaunch the app; confirm the same local progression remains visible.
7. Capture Android logs during launch and navigation:

```bash
adb logcat -c
adb logcat | grep -iE 'SQLite|expo-sqlite|migration|ClashOne|FATAL EXCEPTION'
```

On Windows PowerShell, use:

```powershell
adb logcat -c
adb logcat | Select-String -Pattern 'SQLite|expo-sqlite|migration|ClashOne|FATAL EXCEPTION'
```

### Gate 1 pass criteria

- Development build installs and launches.
- No SQLite native-module initialization failure.
- Database initialization/migrations complete without an exception.
- Existing local progression remains intact after navigation and relaunch.
- No fatal Android exception is observed.

Record any migration or SQLite error verbatim. A successful launch alone is insufficient if the app did not load the local account/progression data.

### Current manual result (reported 2026-12-03)

- Development build: installed and launched successfully.
- Builder interaction: worked successfully.
- Existing local player data: visible and intact.
- Force-close/relaunch persistence and captured Logcat output: not yet reported.
- Status: **partial pass**. The core runtime/data smoke check is positive; close the remaining Gate 1 checklist items before recording a full pass.

## Gate 2 — Native restore integration (still required)

The current PR does not yet provide a device-callable restore test harness. The existing Jest tests mock the database boundary, while the Python SQLite fixture exercises a mirrored SQL contract. Neither executes `restoreCloudProgressionSnapshot` through the native Expo SQLite adapter.

Before this gate can be run, add a development/test-only harness that:
- Creates a uniquely named, isolated SQLite database using the real Expo SQLite module.
- Applies the production v14 owner-scoped schema/migrations to that isolated database.
- Invokes the same internal restore executor used by `restoreCloudProgressionSnapshot`, with an authenticated test owner and deterministic cloud snapshot fixture.
- Never opens or writes the app's normal `coc_tracker.db`.
- Is unavailable in production builds and does not expose caller-controlled owner IDs or database injection through the public restore API.
- Deletes the isolated database in a `finally` cleanup path.

Required native assertions:

1. **Happy path:** all 12 aggregate groups restore and can be read back exactly.
2. **Planner FK ordering:** planner plans and plan items restore with valid references.
3. **Replacement:** existing rows for the selected owner + player tag are replaced, not duplicated.
4. **Owner isolation:** a second owner with the same player tag is unchanged.
5. **Account metadata:** account display/profile metadata is unchanged.
6. **Rollback:** inject a failure after at least one delete/insert and prove the entire pre-restore state remains.
7. **Foreign keys:** `PRAGMA foreign_key_check` returns no rows after success; an invalid reference prevents commit.
8. **Confirmation race:** a local-state change between inspection and transaction causes rejection before any replacement write.
9. **Revision race:** a cloud revision mismatch causes rejection before opening the local transaction.

Do not mark this gate complete until the native harness executes these assertions on Android.

## Result template

```text
Commit:
Build variant:
Device / Android version:
Fresh install or existing install:

Gate 1:
- Install:
- Launch:
- Sign-in:
- SQLite initialization:
- Local account/progression visible:
- Relaunch persistence:
- Logcat errors:

Gate 1 result: PASS / FAIL

Gate 2:
- Native harness available: YES / NO
- Native assertions executed:
- Logs / failure:

Gate 2 result: NOT RUN / PASS / FAIL
```

## References

- Expo SDK 54 SQLite API: https://docs.expo.dev/versions/v54.0.0/sdk/sqlite/
- Expo SDK 54 `withExclusiveTransactionAsync` implementation: https://github.com/expo/expo/blob/sdk-54/packages/expo-sqlite/src/SQLiteDatabase.ts#L134-L179
- Clash of Clans API documentation (game/player domain reference): https://developer.clashofclans.com/
