import { ConfirmModal } from "@/components/ConfirmModal";
import type { HomeColors } from "@/theme/home";
import { useHomeColors } from "@/theme/useHomeColors";
import { initDatabase } from "@/db/initDatabase";
import { configureNotifications } from "@/engine/notifications/notificationEngine";
import { useInAppUpdates } from "@/hooks/useInAppUpdate";
import { RemoteConfigProvider } from "@/provider/remoteConfigProvider";
import {
  hydrateCraftedDefenses,
  hydrateEntities,
} from "@/services/cdnEntities";
import { ensureCraftedLoaded } from "@/services/craftedService";
import {
  hydrateProgression,
  hyradteCraftedDefenseProgression,
  syncProgression,
} from "@/services/progression";
import { syncPremiumStatus } from "@/services/revenueCat/premium";
import { initRevenueCat } from "@/services/revenueCat/revenueCat";
import { isOnboardingComplete } from "@/storage/appConfig";
import { STORAGE_KEYS } from "@/storage/keys";
import { storage } from "@/storage/mmkv";
import { buildSupportInfo } from "@/services/supportDebugInfo";
import { ENV } from "@/config/env";
import { syncEntities } from "@/storage/syncEntities";
import { useAccountStore } from "@/stores/accountStore";
import { useThemeStore } from "@/stores/themeStore";
import { useHammerJamStore } from "@/stores/hammerJamStore";
import { setSessionSource, track } from "@/utils/analytics/analytics";
import { log } from "@/utils/logger";
import { resolveAuthRouteAccess } from "@/services/auth/authRoutePolicy";
import {
  BootContext,
  BootErrorCode,
  BootStage,
  type BootContextValue,
  type BootError,
} from "@/components/boot/BootContext";
import {
  clearPendingAuthProvider,
  consumePendingAuthProvider,
  recordAuthProvider,
} from "@/services/auth/authProviderStorage";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  clearAuthenticatedOwnerContext,
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";
import { startSmartWidgetScheduler } from "@/utils/scheduleWidgetRefresh";
import { emitWidgetUpdate } from "@/utils/widget/widgetEvents";
import { initWidgetManager } from "@/utils/widget/widgetManager";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as Sentry from "@sentry/react-native";
import { ClerkProvider, useAuth, useSession } from "@clerk/expo";
import { SupabaseProvider, useOptionalSupabaseClient } from "@/provider/supabaseProvider";
import { runAutomaticProgressionSync, getProgressionSyncDebounceMs } from "@/services/sync/automaticProgressionSyncCoordinator";
import { inspectOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupReadService";
import { getOwnerProgressionBackupSyncState } from "@/services/sync/ownerProgressionBackupSyncStateService";
import * as SQLite from "expo-sqlite";
import { tokenCache } from "@clerk/expo/token-cache";
import * as Linking from "expo-linking";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { StatusBar } from "expo-status-bar";
import { Stack, usePathname, useRouter, type ErrorBoundaryProps } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
// Keep the native splash visible until React has committed the first themed frame.
// The app preference is read synchronously from MMKV by themeStore/useHomeColors.
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 800, fade: true });

Sentry.init({
  dsn: "https://d2e012e1209309eb649f09114ae454a6@o4511557895258112.ingest.us.sentry.io/4511557898272768",

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: false,

  // Enable Logs
  enableLogs: true,

  // Configure Session Replay
  // replaysSessionSampleRate: 0.1,
  // replaysOnErrorSampleRate: 1,
  integrations: [
    Sentry.mobileReplayIntegration(),
    Sentry.feedbackIntegration(),
  ],

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowList: true,
  }),
});

function RootLayoutContent() {
  const colors = useHomeColors();
  const { isLoaded: isAuthLoaded, isSignedIn, userId } = useAuth();
  const supabaseClient = useOptionalSupabaseClient();
  const { isLoaded: isSessionLoaded, session } = useSession();
  const hasActiveSession = Boolean(session);
  const hasPendingPasswordReset = session?.currentTask?.key === "reset-password";
  const router = useRouter();
  const pathname = usePathname();
  const colorScheme = useThemeStore((state) => state.colorScheme);
  const loadActiveAccount = useAccountStore((s) => s.loadActiveAccount);
  const [bootStage, setBootStage] = useState(BootStage.Initializing);
  const [bootError, setBootError] = useState<BootError | null>(null);
  const [bootedOwnerId, setBootedOwnerId] = useState<string | null>(null);
  const [ownerContextUserId, setOwnerContextUserId] = useState<string | null>(null);
  const [ownerBackupGateOwnerId, setOwnerBackupGateOwnerId] = useState<string | null>(null);
  const [ownerBackupDecisionRequired, setOwnerBackupDecisionRequired] = useState(false);
  const ownerBackupCheckRef = useRef<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const onboardingCompletionPendingRef = useRef(false);

  // Install the Clerk identity before bootstrap can touch private local data.
  // Keep the owner capability stable for same-user session refreshes.
  useLayoutEffect(() => {
    if (!isAuthLoaded || !isSessionLoaded) {
      clearAuthenticatedOwnerId();
      ownerBackupCheckRef.current = null;
      setOwnerBackupGateOwnerId(null);
      setOwnerBackupDecisionRequired(false);
      useAccountStore.getState().resetForOwner(null);
      setOwnerContextUserId(null);
      setBootedOwnerId(null);
      setBootStage(BootStage.Initializing);
      setBootError(null);
      void Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
      emitWidgetUpdate();
      return;
    }

    if (!isSignedIn || !userId || !hasActiveSession) {
      clearAuthenticatedOwnerId();
      ownerBackupCheckRef.current = null;
      setOwnerBackupGateOwnerId(null);
      setOwnerBackupDecisionRequired(false);
      useAccountStore.getState().resetForOwner(null);
      setOwnerContextUserId(null);
      setBootedOwnerId(null);
      setBootStage(BootStage.Initializing);
      setBootError(null);
      if (!hasPendingPasswordReset) clearPendingAuthProvider();
      void Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
      emitWidgetUpdate();
      return;
    }

    const previousOwnerId = useAccountStore.getState().ownerUserId;
    if (previousOwnerId && previousOwnerId !== userId) {
      void Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    }

    if (previousOwnerId !== userId) {
      setOwnerBackupDecisionRequired(false);
      setOwnerBackupGateOwnerId(null);
      setBootedOwnerId(null);
      setBootStage(BootStage.Initializing);
      setBootError(null);
      setRetryCount(0);
    }

    const ownerContext = setAuthenticatedOwnerId(userId);
    setOwnerContextUserId(userId);
    const pendingProvider = consumePendingAuthProvider();
    if (pendingProvider) recordAuthProvider(userId, pendingProvider);
    useAccountStore.getState().resetForOwner(userId);

    return () => clearAuthenticatedOwnerContext(ownerContext);
  }, [
    isAuthLoaded,
    isSessionLoaded,
    isSignedIn,
    userId,
    hasActiveSession,
    hasPendingPasswordReset,
  ]);

  useEffect(() => {
    if (
      isAuthLoaded &&
      isSessionLoaded &&
      hasPendingPasswordReset &&
      pathname !== "/session-tasks/reset-password"
    ) {
      router.replace("/session-tasks/reset-password");
    }
  }, [isAuthLoaded, isSessionLoaded, hasPendingPasswordReset, pathname, router]);

  // Keep onboarding completion reactive because it is stored synchronously in MMKV.
  const [complete, setComplete] = useState(isOnboardingComplete());

  useEffect(() => {
    const subscription = storage.addOnValueChangedListener((key) => {
      if (key === STORAGE_KEYS.ONBOARDING_KEY) {
        setComplete(isOnboardingComplete());
      }
    });

    return () => subscription.remove();
  }, []);
  const bootReady = Boolean(
    isAuthLoaded &&
    isSessionLoaded &&
    isSignedIn &&
    userId &&
    hasActiveSession &&
    ownerContextUserId === userId &&
    bootedOwnerId === userId &&
    bootStage === BootStage.Ready
  );

  const routeAccess = resolveAuthRouteAccess({
    isLoaded: isAuthLoaded && isSessionLoaded,
    isSignedIn: Boolean(isSignedIn),
    onboardingComplete: complete,
    bootReady,
  });


  useEffect(() => {
    if (routeAccess.state === "needs_onboarding") {
      onboardingCompletionPendingRef.current = true;

      // Wait until the protected-route guard has enabled onboarding before navigating.
      if (pathname !== "/onboarding") {
        router.replace("/onboarding");
      }
      return;
    }

    if (
      routeAccess.state !== "ready" ||
      !onboardingCompletionPendingRef.current ||
      ownerBackupGateOwnerId !== userId ||
      ownerBackupDecisionRequired
    ) return;

    onboardingCompletionPendingRef.current = false;
    if (useAccountStore.getState().accounts.length === 0 && pathname !== "/owner-backup") {
      router.replace("/add-account");
    }
  }, [routeAccess.state, router, ownerBackupGateOwnerId, ownerBackupDecisionRequired, userId, pathname]);
  const loadAccounts = useAccountStore((s) => s.loadAccounts);
  const loadLastSync = useAccountStore((s) => s.loadLastSync);

  const appStateRef = useRef(AppState.currentState);

  // Event manifests can change while the app is open. Refresh Hammer Jam when
  // the user returns to the foreground instead of requiring a cold restart.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const wasBackgrounded =
        appStateRef.current === "background" ||
        appStateRef.current === "inactive";

      appStateRef.current = nextState;

      if (wasBackgrounded && nextState === "active") {
        void useHammerJamStore.getState().sync();
      }
    });

    return () => subscription.remove();
  }, []);


  // Reveal the app only after its first frame has the persisted app theme applied.
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  const openSupport = useCallback(async (): Promise<string> => buildSupportInfo(), []);

  async function safeTask(name: string, task: () => Promise<void>) {
    try {
      await task();
    } catch (e) {
      console.error(`${name} failed`, e);

      Sentry.captureException(e, {
        tags: {
          bootstrapTask: name,
        },
      });
    }
  }

  function createBootError(
    code: BootErrorCode,
    stage: BootStage,
    error: unknown,
  ): BootError {
    return {
      code,
      stage,
      message: error instanceof Error ? error.message : "Unknown error",
      error,
    };
  }

  const runCriticalBoot = useCallback(async (ownerContext: ReturnType<typeof captureAuthenticatedOwnerContext>) => {
    try {
      assertAuthenticatedOwnerContext(ownerContext);
      setBootStage(BootStage.Database);

      await initDatabase();
      assertAuthenticatedOwnerContext(ownerContext);
    } catch (e) {
      throw createBootError(BootErrorCode.DATABASE_INIT, BootStage.Database, e);
    }

    try {
      assertAuthenticatedOwnerContext(ownerContext);
      setBootStage(BootStage.LoadingAccounts);

      await loadAccounts();
      assertAuthenticatedOwnerContext(ownerContext);
    } catch (e) {
      throw createBootError(
        BootErrorCode.LOAD_ACCOUNTS,
        BootStage.LoadingAccounts,
        e,
      );
    }

    try {
      assertAuthenticatedOwnerContext(ownerContext);
      setBootStage(BootStage.LoadingActiveAccount);
      await loadActiveAccount();
      assertAuthenticatedOwnerContext(ownerContext);
    } catch (e) {
      throw createBootError(
        BootErrorCode.LOAD_ACTIVE_ACCOUNT,
        BootStage.LoadingActiveAccount,
        e,
      );
    }
  }, [loadAccounts, loadActiveAccount]);

  const runBackgroundBoot = useCallback(async () => {
    await Promise.allSettled([
      safeTask("Hammer Jam", async () => {
        await useHammerJamStore.getState().sync();
      }),

      safeTask("RevenueCat", async () => {
        await initRevenueCat();
        await syncPremiumStatus();
      }),

      safeTask("Crafted", ensureCraftedLoaded),

      safeTask("Notifications", configureNotifications),

      safeTask("Entities", async () => {
        await syncEntities();
        hydrateEntities();
        hydrateCraftedDefenses();
      }),

      safeTask("Progression", async () => {
        await syncProgression();
        hydrateProgression();
        hyradteCraftedDefenseProgression();
      }),

      safeTask("Widgets", async () => {
        initWidgetManager();
        startSmartWidgetScheduler();
        emitWidgetUpdate();
      }),

      safeTask("LastSync", async () => {
        loadLastSync();
      }),
    ]);
  }, [loadLastSync]);

  const bootstrapInFlightRef = useRef<{
    ownerUserId: string;
    promise: Promise<void>;
  } | null>(null);

  const runBootstrap = useCallback((ownerContext: ReturnType<typeof captureAuthenticatedOwnerContext>): Promise<void> => {
    const inFlight = bootstrapInFlightRef.current;
    if (inFlight?.ownerUserId === ownerContext.ownerUserId) {
      return inFlight.promise;
    }

    const pending = (async () => {
      try {
        setBootError(null);

        await runCriticalBoot(ownerContext);
        assertAuthenticatedOwnerContext(ownerContext);

        setBootedOwnerId(ownerContext.ownerUserId);
        setBootStage(BootStage.Ready);

        // Don't block UI
        void runBackgroundBoot();
      } catch (err) {
        // A different Clerk owner may have become active while this bootstrap
        // was awaiting SQLite. Its bootstrap owns the UI now; discard this run.
        try {
          assertAuthenticatedOwnerContext(ownerContext);
        } catch {
          return;
        }

        const boot =
          err && typeof err === "object" && "code" in err && "stage" in err
            ? (err as BootError)
            : createBootError(BootErrorCode.UNKNOWN, BootStage.Fatal, err);
        console.error("Bootstrap Failed", boot);

        Sentry.captureException(boot.error, {
          tags: {
            bootStage: boot.stage,
            bootCode: boot.code,
          },
        });

        track("bootstrap_failed", {
          code: boot.code,
          stage: boot.stage,
          message: boot.message,
        });

        setBootError(boot);
        setBootedOwnerId(null);
        setBootStage(BootStage.Fatal);
      }
    })();

    bootstrapInFlightRef.current = {
      ownerUserId: ownerContext.ownerUserId,
      promise: pending,
    };

    const clearInFlight = () => {
      if (bootstrapInFlightRef.current?.promise === pending) {
        bootstrapInFlightRef.current = null;
      }
    };
    void pending.then(clearInFlight, clearInFlight);

    return pending;
  }, [runCriticalBoot, runBackgroundBoot]);

  useEffect(() => {
    if (
      !isAuthLoaded ||
      !isSessionLoaded ||
      !isSignedIn ||
      !userId ||
      !hasActiveSession ||
      !complete ||
      ownerContextUserId !== userId
    ) return;

    const ownerContext = captureAuthenticatedOwnerContext();
    if (ownerContext.ownerUserId !== userId) return;
    void runBootstrap(ownerContext);
  }, [
    complete,
    hasActiveSession,
    isAuthLoaded,
    isSessionLoaded,
    isSignedIn,
    userId,
    ownerContextUserId,
    runBootstrap,
  ]);

  // Discover the owner backup before the normal sync scheduler can upload
  // local data. New devices must choose restore, keep-local, or defer.
  useEffect(() => {
    if (!bootReady || !supabaseClient || !isSignedIn || !userId) return;
    if (ownerBackupCheckRef.current === userId) return;

    let cancelled = false;
    const ownerContext = captureAuthenticatedOwnerContext();
    ownerBackupCheckRef.current = userId;

    void (async () => {
      try {
        await runAutomaticProgressionSync(supabaseClient);
        assertAuthenticatedOwnerContext(ownerContext);
        const [inspection, syncState] = await Promise.all([
          inspectOwnerProgressionBackup(supabaseClient),
          getOwnerProgressionBackupSyncState(),
        ]);
        assertAuthenticatedOwnerContext(ownerContext);
        if (cancelled) return;

        const hasBackupNeedingDecision =
          (inspection.status === "available" &&
            (syncState.cloudRevision !== inspection.backup.revision ||
              syncState.errorCode === "OWNER_BACKUP_RESTORE_REQUIRED" ||
              syncState.errorCode === "OWNER_PROGRESSION_BACKUP_CONFLICT")) ||
          inspection.status === "unsupported_schema" ||
          inspection.status === "invalid_backup" ||
          (inspection.status === "not_found" && syncState.cloudRevision !== null) ||
          syncState.errorCode === "OWNER_BACKUP_LEGACY_MIGRATION_REQUIRED" ||
          syncState.errorCode === "OWNER_BACKUP_UNSUPPORTED_SCHEMA";

        if (hasBackupNeedingDecision && !syncState.restoreDeferred) {
          setOwnerBackupDecisionRequired(true);
          router.replace("/owner-backup");
        }
      } catch (error) {
        log("Owner backup discovery failed", error);
      } finally {
        if (!cancelled) setOwnerBackupGateOwnerId(userId);
      }
    })();

    return () => {
      cancelled = true;
      if (ownerBackupCheckRef.current === userId) ownerBackupCheckRef.current = null;
    };
  }, [bootReady, supabaseClient, isSignedIn, userId, router]);

  // Start automatic cloud backup only after the authenticated owner has
  // completed boot. SQLite triggers observe writes from every repository and
  // schedule one debounced pass; foreground re-entry also retries pending work.
  useEffect(() => {
    if (!bootReady || !supabaseClient || !isSignedIn || !userId || ownerBackupGateOwnerId !== userId) return;

    let disposed = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let previousAppState = AppState.currentState;

    const scheduleSync = (delayMs = getProgressionSyncDebounceMs()) => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (disposed || AppState.currentState !== "active") return;
        void runAutomaticProgressionSync(supabaseClient).then((summary) => {
          if (summary.nextRetryAtMs !== null) {
            scheduleSync(Math.max(0, summary.nextRetryAtMs - Date.now()));
          }
        }).catch((error) => {
          log("Automatic progression sync pass failed", error);
        });
      }, delayMs);
    };

    const progressionTables = new Set([
      "structure_instances",
      "planner_plans",
      "planner_plan_items",
      "upgrades",
      "entities",
      "building_progress",
      "magic_item_inventory",
      "active_magic_effects",
      "magic_item_usage_events",
      "imported_boosts",
      "gold_pass_settings",
      "re_engagement_boost_settings",
      "accounts",
    ]);

    const databaseSubscription = SQLite.addDatabaseChangeListener((event) => {
      if (progressionTables.has(event.tableName)) scheduleSync();
    });

    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        scheduleSync(0);
      } else if (
        previousAppState === "active" &&
        (nextState === "background" || nextState === "inactive")
      ) {
        // Best-effort flush only. Durable dirty state survives process death.
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = null;
        void runAutomaticProgressionSync(supabaseClient).catch((error) => {
          log("Background progression sync flush failed", error);
        });
      }
      previousAppState = nextState;
    });

    scheduleSync(0);

    return () => {
      disposed = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      databaseSubscription.remove();
      appStateSubscription.remove();
    };
  }, [bootReady, isSignedIn, userId, supabaseClient, ownerBackupGateOwnerId]);

  const {
    updateModalVisible,
    setUpdateModalVisible,
    storeVersion,
    startUpdate,
  } = useInAppUpdates(bootReady);

  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener(
      (notification) => {
        log("📬 RECEIVED", {
          id: notification.request.identifier,
          title: notification.request.content.title,
          body: notification.request.content.body,
          data: notification.request.content.data,
        });
      },
    );

    return () => received.remove();
  }, []);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data;
        log("👆 OPENED", {
          id: response.notification.request.identifier,
          title: response.notification.request.content.title,
          data: response.notification.request.content.data,
        });
        setSessionSource("notification");

        track("notification_open", {
          type: data?.type,
        });
      },
    );

    return () => sub.remove();
  }, []);

  useEffect(() => {
    const handleDeepLink = (url: string) => {
      if (!url) return;

      const { hostname, queryParams } = Linking.parse(url);

      if (queryParams?.source === "widget") {
        setSessionSource("widget");
        track("widget_open", { target: hostname });
      } else {
        setSessionSource("app");
      }

      if (hostname === "add-account") {
        router.push("/add-account");
      }
      if (hostname === "pro") {
        router.push("/pro");
      }
    };

    const sub = Linking.addEventListener("url", ({ url }) => {
      handleDeepLink(url);
    });

    Linking.getInitialURL().then((url) => {
      if (url) handleDeepLink(url);
    });

    return () => {
      sub.remove();
    };
  }, [router]);

  const handleRetry = useCallback(() => {
    if (!isAuthLoaded || !isSessionLoaded || !isSignedIn || !userId || !hasActiveSession || ownerContextUserId !== userId) return;
    const ownerContext = captureAuthenticatedOwnerContext();
    if (ownerContext.ownerUserId !== userId) return;
    setRetryCount((value) => value + 1);
    setBootError(null);
    setBootedOwnerId(null);
    setBootStage(BootStage.Initializing);
    void runBootstrap(ownerContext);
  }, [isAuthLoaded, isSessionLoaded, isSignedIn, userId, hasActiveSession, ownerContextUserId, runBootstrap]);

  const bootContextValue = useMemo<BootContextValue>(() => ({
    stage: bootStage,
    error: bootError,
    retryCount,
    onRetry: handleRetry,
    onOpenSupport: openSupport,
  }), [bootStage, bootError, retryCount, handleRetry, openSupport]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <BottomSheetModalProvider>
        <RemoteConfigProvider enabled={routeAccess.canAccessApp}>
          <BootContext.Provider value={bootContextValue}>
            <>
              <StatusBar style={colorScheme === "light" ? "dark" : "light"} backgroundColor={colors.background} />
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Protected guard={routeAccess.canAccessLoading}>
                  <Stack.Screen name="boot" />
                </Stack.Protected>
                <Stack.Protected guard={routeAccess.canAccessSignIn}>
                  <Stack.Screen name="sign-in" />
                  <Stack.Screen name="forgot-password" />
                  <Stack.Screen name="reset-password-code" />
                  <Stack.Screen name="reset-password" />
                  <Stack.Screen name="session-tasks/reset-password" />
                </Stack.Protected>
                <Stack.Protected guard={routeAccess.canAccessOnboarding}>
                  <Stack.Screen name="onboarding" />
                </Stack.Protected>
                <Stack.Protected guard={routeAccess.canAccessApp}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="achievements" />
                  <Stack.Screen name="add-account" />
                  <Stack.Screen name="owner-backup" />
                  <Stack.Screen name="magic-items" />
                  <Stack.Screen name="pro" />
                  <Stack.Screen name="profile/troops" />
                  <Stack.Screen name="upload-json" />
                  <Stack.Screen name="value" />
                </Stack.Protected>
                <Stack.Screen name="delete-account" />
                <Stack.Screen name="+not-found" />
              </Stack>
              <ConfirmModal
                visible={updateModalVisible}
                title="New Version Available"
                message={"A newer version of Clash One is available.\n\nVersion: " + (storeVersion ?? "Latest") + "\n\n• Bug fixes\n• New features\n• Performance improvements\n\nUpdate now for the best experience."}
                confirmText="Update"
                cancelText="Later"
                onConfirm={async () => {
                  track("update_accepted");
                  setUpdateModalVisible(false);
                  await startUpdate();
                }}
                onCancel={() => {
                  track("update_dismissed");
                  setUpdateModalVisible(false);
                }}
              />
            </>
          </BootContext.Provider>
        </RemoteConfigProvider>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

const publishableKey = ENV.KEYS.CLERK_PUBLISHABLE_KEY;

if (!publishableKey) {
  throw new Error(
    "Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Add your Clerk Publishable Key to the project environment.",
  );
}

function RootLayout() {
  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache} taskUrls={{ "reset-password": "/session-tasks/reset-password" }}>
      <SupabaseProvider>
        <RootLayoutContent />
      </SupabaseProvider>
    </ClerkProvider>
  );
}

export default Sentry.wrap(RootLayout);

/**
 * Last-resort UI for render errors in the route tree.
 * Boot failures remain handled by the dedicated bootstrap recovery screen above.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const colors = useHomeColors();
  const colorScheme = useThemeStore((state) => state.colorScheme);
  const styles = useMemo(() => createStyles(colors), [colors]);

  useEffect(() => {
    Sentry.captureException(error, { tags: { errorBoundary: "root-route" } });
  }, [error]);

  return (
    <View style={[styles.container, styles.loadingOverlay, styles.boundaryContainer]}>
      <StatusBar
        style={colorScheme === "light" ? "dark" : "light"}
        backgroundColor={colors.background}
      />
      <View style={styles.boundaryContent}>
        <Ionicons name="warning-outline" size={44} color={colors.gold} />
        <Text style={styles.loadingTitle}>Something went wrong</Text>
        <Text style={[styles.loadingMessage, styles.boundaryMessage]}>
          Clash One hit an unexpected screen error. Please try again.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void retry();
          }}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>Try Again</Text>
        </Pressable>
        {__DEV__ && (
          <Text selectable style={[styles.errorValue, styles.boundaryDetails]}>
            {error.message}
          </Text>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingOverlay: {
    flex: 1,
    backgroundColor: colors.background,
  },
  boundaryContainer: {
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  boundaryContent: {
    alignItems: "center",
    gap: 14,
  },
  boundaryMessage: {
    textAlign: "center",
    lineHeight: 20,
  },
  boundaryDetails: {
    marginTop: 8,
    textAlign: "center",
  },
  loadingTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.gold,
    letterSpacing: 0.5,
  },
  loadingMessage: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: "500",
  },
  errorValue: {
    color: colors.textPrimary,
    marginTop: 2,
    fontSize: 13,
  },
  retryButton: {
    marginTop: 22,
    backgroundColor: colors.gold,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 30,
  },
  retryText: {
    color: colors.textDark,
    fontWeight: "800",
    fontSize: 15,
  },
});
