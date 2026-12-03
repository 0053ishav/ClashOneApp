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
- Follow-up: user reports that all remaining Gate 1 checks passed, including persistence after relaunch.
- Logcat: user reports all checks passed; raw log excerpt and device/Android build details were not supplied with the result.
- Status: **user-reported pass**. Retain the missing device metadata/log excerpt as an evidence-quality limitation, not as an assertion of a known runtime failure.

## Gate 2 — Native restore integration (completed; developer screen removed)

The native restore integration harness was run on Android and the user reported that every check passed on 2026-12-03. The temporary Expo Router screen used to invoke it has since been removed, along with its route registration, because device validation is complete.

The reusable harness implementation remains at `services/sync/devNativeRestoreHarness.ts`. It creates a uniquely named disposable database, applies the production migration chain, and invokes the same internal transaction executor used by the authenticated restore service. It does not invoke the public cloud orchestration layer or use a real cloud account; cloud revision and authenticated-owner orchestration remain covered by service-level Jest tests.

**Current state:**
- `app/dev/native-restore.tsx`: removed.
- `app/_layout.tsx`: no longer registers `dev/native-restore`.
- `services/sync/devNativeRestoreHarness.ts`: retained as the native harness implementation.
- The deep link `clashone:///dev/native-restore` is no longer a supported route and must not be used.
- The production restore UI/lifecycle flow remains a separate, unfinished milestone.

### Native harness safety and coverage

The harness implementation:
- Creates a uniquely named, isolated SQLite database using the real Expo SQLite module.
- Applies the production v1-v14 migration chain to that isolated database.
- Invokes the same internal restore executor used by `restoreCloudProgressionSnapshot`, with synthetic owner identities and a deterministic local snapshot fixture. The public production entry point still owns Clerk authentication and cloud revision checks.
- Never opens or writes the app's normal `coc_tracker.db`.
- Deletes the isolated database in a `finally` cleanup path.

The reported device run covered:
1. **Production migrations:** production v1-v14 migration chain completes on the isolated database.
2. **Happy path:** all 12 aggregate groups restore and representative values read back.
3. **Planner FK ordering:** planner plans and plan items restore with valid references.
4. **Replacement:** the selected owner's old progression row is replaced.
5. **Owner isolation:** a second owner with the same player tag is unchanged.
6. **Account metadata:** account display/profile metadata is unchanged.
7. **Rollback:** an injected insert failure after deletes and earlier inserts leaves the complete prior state intact.
8. **Confirmation recheck:** stale empty-account confirmation is rejected before writes.
9. **Foreign keys:** an invalid planner reference is rejected and rolled back; the successful restore leaves `PRAGMA foreign_key_check` empty.
10. **Cleanup:** the isolated database is closed and deleted in `finally`.

### Re-running native validation in the future

There is intentionally no in-app screen or route for this harness now. If a future change to the restore executor, SQLite transaction behavior, or migration chain requires another device run, first add a temporary development-only invocation entry point in a dedicated change, register it only under `__DEV__`, run the harness on Android, record the commit/device/result, and remove that temporary entry point again after validation.

Do not restore the old deep link or expose a test route in production. Do not mark a future native validation run as passed based solely on the historical 2026-12-03 report.

### Current manual result (reported 2026-12-03)

- Harness route at time of testing: `/dev/native-restore` (temporary route subsequently removed).
- Result: user reports that every native integration check passed.
- Raw PASS output, device model, Android version, and exact tested commit were not included in the report.
- Exit procedure: user confirmed that force-stopping the package and relaunching it through the normal launcher returned the app to its normal screen.
- Status: **user-reported pass**. The native transaction integration gate is considered passed for this PR, with the evidence metadata limitation recorded.

The existing service-level Jest tests separately cover cloud revision mismatch before local transaction creation and authenticated owner-context checks. The native harness does not test the complete authenticated cloud orchestration path through the Android adapter.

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
