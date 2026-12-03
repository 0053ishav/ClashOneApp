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

## Gate 2 — Native restore integration (user-reported pass)

A development-only device harness is available at the Expo Router path `/dev/native-restore`. The harness creates a uniquely named disposable database, applies the production migration chain, and invokes the same internal transaction executor used by the authenticated restore service. It does not invoke the public cloud orchestration layer or use a real cloud account; cloud revision and authenticated-owner orchestration remain covered by the service-level Jest tests.

The harness must continue to satisfy these constraints:
- Creates a uniquely named, isolated SQLite database using the real Expo SQLite module.
- Applies the production v14 owner-scoped schema/migrations to that isolated database.
- Invokes the same internal restore executor used by `restoreCloudProgressionSnapshot`, with synthetic owner identities and a deterministic local snapshot fixture. The public production entry point still owns Clerk authentication and cloud revision checks.
- Never opens or writes the app's normal `coc_tracker.db`.
- Is unavailable in production builds and does not expose caller-controlled owner IDs or database injection through the public restore API.
- Deletes the isolated database in a `finally` cleanup path.

### Running the device harness

1. Install/rebuild the latest development build from this PR.
2. Start Metro with `npm run start:dev`.
3. Open the app route using the configured scheme:

```bash
adb shell am start -a android.intent.action.VIEW -d "clashone:///dev/native-restore"
```

4. Tap **Run native integration checks**.
5. Save the displayed PASS list and any failure message with the commit SHA and Android version.

The harness is gated by `__DEV__`, uses synthetic owner IDs, and never imports or opens the app's production database singleton.

### Exiting the Native Restore Integration screen

The developer screen is a separately registered development route. Opening its deep link navigates the current app task to that route; it does not mean the route becomes the app's permanent launcher screen. To leave it and return to the normal app:

**Windows PowerShell or any terminal with ADB:**

1. Force-stop Clash One:

```bash
adb shell am force-stop com.strngelabs.clashone
```

2. Relaunch the app through its normal launcher activity (not the deep link):

```bash
adb shell monkey -p com.strngelabs.clashone 1
```

3. If you also want to stop the local Metro server, go to the terminal where `npm run start:dev` is running and press **Ctrl+C**. This is optional; stopping Metro is not required to exit the screen.

**Important:** Do not run the `clashone:///dev/native-restore` deep link when you want the normal app. It explicitly opens the developer test route. Do not delete the harness or remove its route registration just to exit the screen; use the force-stop and normal-launch commands above. The route remains available in development builds for future validation and is excluded from production builds by the `__DEV__` guard.

If the normal launcher command still opens the developer screen, inspect the app's initial-route/redirect configuration in `app/_layout.tsx`; do not start deleting route files or changing navigation until that cause is confirmed.

### Current manual result (reported 2026-12-03)

- Harness route: `/dev/native-restore`.
- Result: user reports that every native integration check passed.
- This covers the harness assertions below, including production migrations, all 12 snapshot groups, replacement, planner references, owner isolation, metadata preservation, confirmation recheck, rollback, foreign-key rejection/integrity, and cleanup.
- Raw PASS output, device model, Android version, and exact tested commit were not included in the report.
- Exit procedure: user confirmed that force-stopping the package and relaunching it through the normal launcher (steps 1–3 in the exit procedure, with Metro stopped) returned the app to its normal screen.
- Status: **user-reported pass**. The native transaction integration gate is considered passed for this PR, with the evidence metadata limitation recorded.

The device harness currently asserts:

1. **Production migrations:** the production v1-v14 migration chain completes on the isolated database.
2. **Happy path:** all 12 aggregate groups restore and representative values read back.
3. **Planner FK ordering:** planner plans and plan items restore with valid references.
4. **Replacement:** the selected owner's old progression row is replaced.
5. **Owner isolation:** a second owner with the same player tag is unchanged.
6. **Account metadata:** account display/profile metadata is unchanged.
7. **Rollback:** an injected insert failure after deletes and earlier inserts leaves the complete prior state intact.
8. **Confirmation recheck:** stale empty-account confirmation is rejected before writes.
9. **Foreign keys:** an invalid planner reference is rejected and rolled back; the successful restore leaves `PRAGMA foreign_key_check` empty.
10. **Cleanup:** the isolated database is closed and deleted in `finally`.

The existing service-level Jest tests separately cover cloud revision mismatch before local transaction creation and authenticated owner-context checks. Do not mark Gate 2 complete until the device harness has actually run successfully on Android and its result/logs are recorded.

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
