import { ConfirmModal } from "@/components/ConfirmModal";
import { ClerkAccountSection } from "@/components/settings/ClerkAccountSection";
import { useOptionalSupabaseClient } from "@/provider/supabaseProvider";
import { deleteClashOneAccountData } from "@/services/accountDeletionService";
import { runAutomaticProgressionSync } from "@/services/sync/automaticProgressionSyncCoordinator";
import { listProgressionSyncRecords, refreshProgressionSyncConflictRevision, resolveProgressionSyncConflictUsingLocal, type LocalProgressionSyncRecord } from "@/services/sync/progressionSyncStateService";
import { exportLocalProgressionSnapshot } from "@/services/sync/progressionSnapshotExporter";
import { inspectCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotReadService";
import { decideProgressionRestore } from "@/services/sync/progressionRestoreDecision";
import { restoreCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotRestoreService";
import { useClerk } from "@clerk/expo";
import type { HomeColors } from "@/theme/home";
import { useHomeColors } from "@/theme/useHomeColors";
import { useThemeStore } from "@/stores/themeStore";
import {
  GoldPassBoostButton,
  GoldPassBoostQuickPanel,
} from "@/components/goldPass/GoldPassBoostQuickPanel";
import {
  ReEngagementBoostButton,
  ReEngagementBoostQuickPanel,
  type ReEngagementBoostDraft,
} from "@/components/reEngagement/ReEngagementBoostQuickPanel";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  clearAuthenticatedOwnerContext,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";
import { usePlayerProfile } from "@/hooks/usePlayerProfile";
import { insertTestUpgrade } from "@/services/upgradeService";
import {
  clearTrackedUpgrades,
  resetVillageData,
  updateAccountColor,
  updateBuilderCount,
} from "@/services/accountService";
import { getAccountState } from "@/services/accountStateService";
import {
  getGoldPassBoostSettings,
  saveGoldPassBoostSettings as persistGoldPassBoostSettings,
} from "@/services/goldPassBoostService";
import {
  deleteReEngagementBoostSettings,
  getReEngagementBoostSettings,
  saveReEngagementBoostSettings,
} from "@/services/reEngagementBoostService";
import {
  getNotificationsEnabled,
  setNotificationsEnabled,
} from "@/storage/notificationConfig";
import {
  resetPlayerProfile,
  updateLocalBuilderCount,
} from "@/storage/playerProfile";
import { useAccountStore } from "@/stores/accountStore";
import type { GoldPassBoostSettings } from "@/types/goldPass";
import type { ReEngagementBoostSettings } from "@/types/reEngagementBoost";
import { track } from "@/utils/analytics/analytics";
import { formatTimeAgo } from "@/utils/formatTimeAgo";
import { resolveEntityIcon } from "@/utils/icons/resolveEntityIcon";
import { resyncNotifications } from "@/utils/notificationSync";
import * as Application from "expo-application";

import { ChiefCard } from "@/components/ChiefCard";
import { SupportModal } from "@/components/SupportModal";
import { XPBadge } from "@/components/XPBadge";
import { ENV } from "@/config/env";
import { requestNotificationPermissions } from "@/services/notifications/notificationPermissions";
import { restorePurchases } from "@/services/revenueCat/purchase";
import { buildSupportInfo } from "@/services/supportDebugInfo";
import { usePremiumStore } from "@/stores/premiumStore";
import {
  startSmartWidgetScheduler,
  stopSmartWidgetScheduler,
} from "@/utils/scheduleWidgetRefresh";
import { emitWidgetUpdate } from "@/utils/widget/widgetEvents";
import { deleteWidgetCaches } from "@/utils/widget/widgetCache";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import * as Notifications from "expo-notifications";
import { useFocusEffect, useRouter } from "expo-router";
import { Children, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

type IconName = keyof typeof Ionicons.glyphMap;

const GOLD = "#fbbf24";
const RED = "#ef4444";
const MIN_BUILDERS = 1;
const MAX_BUILDERS = 6;

type GoldPassBoostField = "builderBoostPercent" | "researchBoostPercent";
type GoldPassBoostUpdates = Partial<
  Pick<GoldPassBoostSettings, GoldPassBoostField>
>;

const ACCOUNT_COLORS = [
  "#fbbf24", // amber
  "#60a5fa", // blue
  "#34d399", // green
  "#f472b6", // pink
  "#a78bfa", // purple
  "#fb923c", // orange
  "#22d3ee", // cyan
  "#f87171", // red
];

/* ────────────────────────────────────────────────────────────
 * Building blocks: Section (grouped card) + Row (list item)
 * ──────────────────────────────────────────────────────────── */

function Section({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: React.ReactNode;
}) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const items = Children.toArray(children);

  return (
    <View style={styles.section}>
      {!!title && <Text style={styles.sectionTitle}>{title}</Text>}

      <View style={styles.group}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 && <View style={styles.divider} />}
            {child}
          </View>
        ))}
      </View>

      {!!footer && <Text style={styles.sectionFooter}>{footer}</Text>}
    </View>
  );
}

interface RowProps {
  title: string;
  /** Text, or a custom node for richer meta lines. */
  subtitle?: React.ReactNode;
  icon?: IconName;
  iconColor?: string;
  /** Replaces the icon chip (avatars, images). */
  leading?: React.ReactNode;
  /** Inline next to the title (badges). */
  titleAccessory?: React.ReactNode;
  /** Muted text at the trailing edge. */
  value?: string;
  /** Custom trailing node (switch, stepper, buttons). */
  right?: React.ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}

function Row({
  title,
  subtitle,
  icon,
  iconColor = GOLD,
  leading,
  titleAccessory,
  value,
  right,
  chevron,
  destructive,
  onPress,
  onLongPress,
  accessibilityLabel,
}: RowProps) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tint = destructive ? colors.danger : iconColor;
  const interactive = !!onPress || !!onLongPress;

  return (
    <Pressable
      disabled={!interactive}
      accessibilityRole={interactive ? "button" : undefined}
      accessibilityLabel={accessibilityLabel ?? title}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      {leading ??
        (icon && (
          <View style={[styles.iconChip, { backgroundColor: tint + "26" }]}>
            <Ionicons name={icon} size={17} color={tint} />
          </View>
        ))}

      <View style={styles.rowText}>
        <View style={styles.rowTitleLine}>
          <Text
            style={[styles.rowTitle, destructive && { color: RED }]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {titleAccessory}
        </View>

        {typeof subtitle === "string" ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : (
          subtitle
        )}
      </View>

      {!!value && <Text style={styles.rowValue}>{value}</Text>}
      {right}
      {chevron && <Ionicons name="chevron-forward" size={16} color="#475569" />}
    </Pressable>
  );
}

function IconButton({
  icon,
  color = "#64748b",
  active,
  label,
  onPress,
}: {
  icon: IconName;
  color?: string;
  active?: boolean;
  label: string;
  onPress: () => void;
}) {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        active && styles.iconButtonActive,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={16} color={active ? "#0f172a" : color} />
    </Pressable>
  );
}

/* ────────────────────────────────────────────────────────────
 * Screen
 * ──────────────────────────────────────────────────────────── */

export default function SettingsScreen() {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const colorScheme = useThemeStore((state) => state.colorScheme);
  const setColorScheme = useThemeStore((state) => state.setColorScheme);
  const router = useRouter();
  const { signOut } = useClerk();
  const supabaseClient = useOptionalSupabaseClient();
  const insets = useSafeAreaInsets();

  const accounts = useAccountStore((s) => s.accounts);
  const loadAccounts = useAccountStore((s) => s.loadAccounts);
  const switchAccount = useAccountStore((s) => s.switchAccount);
  const removeAccount = useAccountStore((s) => s.removeAccount);
  const setProfile = useAccountStore((s) => s.setProfile);
  const widgetPrefs = useAccountStore((s) => s.widgetPrefs);
  const setWidgetAccount = useAccountStore((s) => s.setWidgetAccount);
  const activeTag = useAccountStore((s) => s.activeTag);

  const [progressionSyncRecord, setProgressionSyncRecord] =
    useState<LocalProgressionSyncRecord | null>(null);
  const [ownerProgressionSyncRecords, setOwnerProgressionSyncRecords] =
    useState<LocalProgressionSyncRecord[]>([]);
  const [progressionSyncStatusFailed, setProgressionSyncStatusFailed] = useState(false);
  const [isRetryingProgressionSync, setIsRetryingProgressionSync] = useState(false);

  const [goldPassSettings, setGoldPassSettings] =
    useState<GoldPassBoostSettings | null>(null);
  const [isLoadingGoldPassSettings, setIsLoadingGoldPassSettings] =
    useState(false);
  const [goldPassSettingsLoadFailed, setGoldPassSettingsLoadFailed] =    useState(false);
  const [isSavingGoldPassSettings, setIsSavingGoldPassSettings] =
    useState(false);
  const goldPassLoadRequestRef = useRef(0);
  const [showGoldPassPopover, setShowGoldPassPopover] = useState(false);

  const [reEngagementSettings, setReEngagementSettings] =
    useState<ReEngagementBoostSettings | null>(null);
  const [isLoadingReEngagementSettings, setIsLoadingReEngagementSettings] =
    useState(false);
  const [reEngagementSettingsLoadFailed, setReEngagementSettingsLoadFailed] =
    useState(false);
  const [isSavingReEngagementSettings, setIsSavingReEngagementSettings] =
    useState(false);
  const reEngagementLoadRequestRef = useRef(0);
  const [showReEngagementPopover, setShowReEngagementPopover] = useState(false);

  const activeGoldPassSettings =
    goldPassSettings?.accountTag === activeTag ? goldPassSettings : null;
  const activeReEngagementSettings =
    reEngagementSettings?.accountTag === activeTag
      ? reEngagementSettings
      : null;

  const { profile } = usePlayerProfile();
  const activeAccount = accounts.find((a) => a.tag === activeTag);
  const isPremium = usePremiumStore((s) => s.isPremium);
  const dbBuilderCount = activeAccount?.builderCount ?? 1;

  const [localBuilderCount, setLocalBuilderCount] =
    useState<number>(dbBuilderCount);

  const [localNotificationsEnabled, setLocalNotificationsEnabled] =
    useState(false);
  const [showResetAccountModal, setShowResetAccountModal] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showClearUpgradesModal, setShowClearUpgradesModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [accountToDelete, setAccountToDelete] = useState<
    (typeof accounts)[0] | null
  >(null);
  const [editColorFor, setEditColorFor] = useState<(typeof accounts)[0] | null>(
    null,
  );
  const [showBuilderErrorModal, setShowBuilderErrorModal] = useState(false);
  const [requiredBuilders, setRequiredBuilders] = useState(0);
  const loadLastSync = useAccountStore((s) => s.loadLastSync);
  const clearLastSync = useAccountStore((s) => s.clearLastSync);
  const lastJsonSyncMap = useAccountStore((s) => s.lastJsonSyncMap);
  const lastSync = activeTag ? lastJsonSyncMap[activeTag] : null;

  const widgetTag = widgetPrefs.selectedAccountTag ?? activeTag;

  const [showSupport, setShowSupport] = useState(false);

  const [debugInfo, setDebugInfo] = useState("");

  useEffect(() => {
    track("screen_view", { screen: "settings" });
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Settings can be mounted eagerly while hidden. Defer account and sync
      // metadata reads until the user actually opens this tab.
      loadAccounts();
      loadLastSync();
    }, [loadAccounts, loadLastSync]),
  );

  useEffect(() => {
    // Never leave the previous village's backup status visible during an
    // account switch while the next owner-scoped read is still in flight.
    setProgressionSyncRecord(null);
    setOwnerProgressionSyncRecords([]);
    setProgressionSyncStatusFailed(false);
  }, [activeTag]);

  const refreshProgressionSyncStatus = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const tag = activeTag;
      if (!tag) {
        setProgressionSyncRecord(null);
        setOwnerProgressionSyncRecords([]);
        setProgressionSyncStatusFailed(false);
        return;
      }

      try {
        const records = await listProgressionSyncRecords();
        const record = records.find((item) => item.playerTag === tag) ?? null;
        if (isCurrent() && useAccountStore.getState().activeTag === tag) {
          setOwnerProgressionSyncRecords(records);
          setProgressionSyncRecord(record);
          setProgressionSyncStatusFailed(false);
        }
      } catch {
        if (isCurrent() && useAccountStore.getState().activeTag === tag) {
          setProgressionSyncStatusFailed(true);
        }
      }
    },
    [activeTag],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void refreshProgressionSyncStatus(() => !cancelled);
      return () => {
        cancelled = true;
      };
    }, [refreshProgressionSyncStatus]),
  );

  const refreshObservedCloudRevision = async (
    record: LocalProgressionSyncRecord,
    playerTag: NonNullable<typeof activeTag>,
    currentCloudRevision: number,
  ): Promise<boolean> => {
    const ownerContext = captureAuthenticatedOwnerContext();
    const updated = await refreshProgressionSyncConflictRevision({
      playerTag,
      generation: record.generation,
      expectedPreviousCloudRevision: record.conflictRevision,
      currentCloudRevision,
    });
    assertAuthenticatedOwnerContext(ownerContext);
    if (updated) await refreshProgressionSyncStatus();
    return updated;
  };

  const retryProgressionSync = async () => {
    if (!supabaseClient || isRetryingProgressionSync) return;
    setIsRetryingProgressionSync(true);
    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      await runAutomaticProgressionSync(supabaseClient);
      assertAuthenticatedOwnerContext(ownerContext);
      await refreshProgressionSyncStatus();
    } catch {
      Alert.alert(
        "Backup couldn't be checked",
        "Your local progression is safe. Check your connection and try again.",
      );
    } finally {
      setIsRetryingProgressionSync(false);
    }
  };

  const replaceCloudBackupWithThisDevice = async () => {
    const record = progressionSyncRecord;
    const playerTag = activeTag;
    if (!record || !playerTag || !supabaseClient) return;

    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      const inspection = await inspectCloudProgressionSnapshot({
        client: supabaseClient,
        playerTag,
      });
      assertAuthenticatedOwnerContext(ownerContext);
      if (
        inspection.status === "available" &&
        inspection.cloud.revision !== record.conflictRevision
      ) {
        const refreshed = await refreshObservedCloudRevision(
          record,
          playerTag,
          inspection.cloud.revision,
        );
        Alert.alert(
          "Cloud backup changed",
          refreshed
            ? "The latest cloud revision has been recorded. Review the updated comparison before choosing again."
            : "The backup state changed again while it was being reviewed. Refresh and try again.",
        );
        return;
      }
      if (inspection.status !== "available") {
        Alert.alert(
          "Cloud backup unavailable",
          "The cloud snapshot cannot currently be verified. Nothing was replaced.",
        );
        return;
      }

      const local = await exportLocalProgressionSnapshot(playerTag);
      assertAuthenticatedOwnerContext(ownerContext);
      const count = (state: typeof local.state) =>
        `Structure instances: ${state.structureInstances.length} · Upgrades: ${state.upgrades.length} · Plans: ${state.plannerPlans.length}`;
      const localHasData = Boolean(
        local.state.structureInstances.length || local.state.plannerPlans.length ||
        local.state.plannerPlanItems.length || local.state.upgrades.length ||
        local.state.entities.length || local.state.buildingProgress.length ||
        local.state.magicItemInventory.length || local.state.activeMagicEffects.length ||
        local.state.magicItemUsageEvents.length || local.state.importedBoosts ||
        local.state.goldPassSettings || local.state.reEngagementBoostSettings
      );
      if (!localHasData) {
        Alert.alert(
          "Nothing to back up from this device",
          "This device has no progression data to replace the cloud backup. Restore the cloud version instead so it is not overwritten by an empty snapshot.",
        );
        return;
      }
      const message =
        `This permanently replaces cloud revision ${inspection.cloud.revision} with this device's progression. There is no automatic merge.\n\nTHIS DEVICE (captured ${new Date(local.clientUpdatedAt).toLocaleString()})\n${count(local.state)}\n\nCLOUD BACKUP (updated ${new Date(inspection.cloud.updatedAt).toLocaleString()})\n${count(inspection.state)}\n\nOnly continue if this device contains the version you want to keep.`;

      Alert.alert("Replace cloud backup with this device?", message, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Replace cloud backup",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                assertAuthenticatedOwnerContext(ownerContext);
                const resolved = await resolveProgressionSyncConflictUsingLocal({
                  playerTag,
                  generation: record.generation,
                  expectedCloudRevision: inspection.cloud.revision,
                });
                assertAuthenticatedOwnerContext(ownerContext);
                if (!resolved) {
                  Alert.alert("Backup changed", "Your choice could not be applied. Review the latest backup state.");
                  await refreshProgressionSyncStatus();
                  return;
                }
                const syncSummary = await runAutomaticProgressionSync(supabaseClient);
                assertAuthenticatedOwnerContext(ownerContext);
                await refreshProgressionSyncStatus();
                if (syncSummary.uploaded > 0 && syncSummary.conflicted === 0 && syncSummary.failed === 0) {
                  Alert.alert("Cloud backup replaced", "This device's progression was uploaded to the cloud.");
                } else {
                  Alert.alert(
                    "Cloud backup was not replaced",
                    "The upload could not be confirmed. Both versions remain protected; review the backup status and try again.",
                  );
                }
              } catch {
                await refreshProgressionSyncStatus();
                Alert.alert(
                  "Couldn't replace cloud backup",
                  "Your local progression is unchanged. The cloud revision may have changed; review the backup again.",
                );
              }
            })();
          },
        },
      ]);
    } catch {
      Alert.alert(
        "Couldn't compare backups",
        "Your local progression and cloud backup are unchanged. Check your connection and try again.",
      );
    }
  };

  const restoreCloudProgression = async () => {
    const record = progressionSyncRecord;
    const playerTag = activeTag;
    if (!record || !playerTag || !supabaseClient) return;

    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      const inspection = await inspectCloudProgressionSnapshot({
        client: supabaseClient,
        playerTag,
      });
      assertAuthenticatedOwnerContext(ownerContext);
      if (
        inspection.status === "available" &&
        inspection.cloud.revision !== record.conflictRevision
      ) {
        const refreshed = await refreshObservedCloudRevision(
          record,
          playerTag,
          inspection.cloud.revision,
        );
        Alert.alert(
          "Cloud backup changed",
          refreshed
            ? "The latest cloud revision has been recorded. Review the updated comparison before restoring."
            : "The backup state changed again while it was being reviewed. Refresh and try again.",
        );
        return;
      }
      if (inspection.status !== "available") {
        Alert.alert(
          "Cloud backup unavailable",
          "The cloud snapshot cannot currently be verified. Nothing was restored.",
        );
        return;
      }

      const decision = decideProgressionRestore(inspection);
      if (decision.status !== "confirmation_required") {
        Alert.alert(
          "Cloud backup unavailable",
          "This snapshot cannot currently be restored safely. Your local progression remains unchanged.",
        );
        return;
      }

      const local = await exportLocalProgressionSnapshot(playerTag);
      assertAuthenticatedOwnerContext(ownerContext);
      const count = (state: typeof local.state) =>
        `Structures: ${state.structureInstances.length} · Upgrades: ${state.upgrades.length} · Plans: ${state.plannerPlans.length}`;
      const confirmationMessage =
        `THIS DEVICE\n${count(local.state)}\n\nCLOUD BACKUP (revision ${inspection.cloud.revision})\n${count(decision.candidate.state)}\n\nRestoring replaces this device's progression. The cloud copy remains unchanged; no merge is performed.`;
      Alert.alert("Restore cloud backup?", confirmationMessage, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore backup",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                assertAuthenticatedOwnerContext(ownerContext);
                await restoreCloudProgressionSnapshot({
                  client: supabaseClient,
                  playerTag: decision.candidate.playerTag,
                  expectedCloudRevision: decision.candidate.cloudRevision,
                  confirmation: decision.confirmation,
                  state: decision.candidate.state,
                });
                assertAuthenticatedOwnerContext(ownerContext);
                await refreshProgressionSyncStatus();
                Alert.alert("Backup restored", "Cloud progression is now on this device.");
              } catch {
                await refreshProgressionSyncStatus();
                Alert.alert(
                  "Restore couldn't be completed",
                  "The local progression was not replaced. The cloud revision may have changed. Review the conflict again.",
                );
              }
            })();
          },
        },
      ]);
    } catch {
      Alert.alert(
        "Couldn't inspect cloud backup",
        "Your local progression is unchanged. Check your connection and try again.",
      );
    }
  };

  const resolveProgressionConflict = async () => {
    const record = progressionSyncRecord;
    const playerTag = activeTag;
    if (
      !record ||
      (!record.restoreDeferred && record.errorCode !== "PROGRESSION_SNAPSHOT_CONFLICT") ||
      !playerTag ||
      !supabaseClient
    ) return;

    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      const inspection = await inspectCloudProgressionSnapshot({
        client: supabaseClient,
        playerTag,
      });
      assertAuthenticatedOwnerContext(ownerContext);
      if (
        inspection.status === "available" &&
        inspection.cloud.revision !== record.conflictRevision
      ) {
        const refreshed = await refreshObservedCloudRevision(
          record,
          playerTag,
          inspection.cloud.revision,
        );
        Alert.alert(
          "Cloud backup changed",
          refreshed
            ? "The latest cloud revision has been recorded. Open the comparison again before choosing."
            : "The backup state changed again while it was being reviewed. Refresh and try again.",
        );
        return;
      }
      if (inspection.status !== "available") {
        Alert.alert(
          "Cloud backup unavailable",
          "The cloud snapshot cannot currently be verified. No changes were made.",
        );
        return;
      }

      const local = await exportLocalProgressionSnapshot(playerTag);
      assertAuthenticatedOwnerContext(ownerContext);
      const count = (state: typeof local.state) =>
        "Structure instances: " + state.structureInstances.length +
        " · Upgrades: " + state.upgrades.length +
        " · Plans: " + state.plannerPlans.length;
      const summary =
        "THIS DEVICE (captured " + new Date(local.clientUpdatedAt).toLocaleString() + ")\n" +
        count(local.state) + "\n\n" +
        "CLOUD BACKUP (revision " + inspection.cloud.revision +
        ", updated " + new Date(inspection.cloud.updatedAt).toLocaleString() + ")\n" +
        count(inspection.state) + "\n\nChoose which version to keep. No automatic merge is available.";

      Alert.alert(
        record.restoreDeferred ? "Review skipped restore" : "Resolve backup conflict",
        summary,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Replace cloud backup",
            style: "destructive",
            onPress: () => void replaceCloudBackupWithThisDevice(),
          },
          {
            text: "Restore cloud backup",
            onPress: () => void restoreCloudProgression(),
          },
        ],
      );
    } catch {
      Alert.alert(
        "Couldn't compare backups",
        "Your local progression and cloud backup are unchanged. Check your connection and try again.",
      );
    }
  };

  useEffect(() => {
    const acc = accounts.find((a) => a.tag === activeTag);
    if (!acc) return;

    setLocalBuilderCount(acc.builderCount);
  }, [accounts, activeTag]);

  const loadGoldPassSettings = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const requestId = ++goldPassLoadRequestRef.current;

      if (!activeTag) {
        setGoldPassSettings(null);
        setIsLoadingGoldPassSettings(false);
        setGoldPassSettingsLoadFailed(false);
        return;
      }

      const requestIsCurrent = () =>
        isCurrent() &&
        goldPassLoadRequestRef.current === requestId &&
        useAccountStore.getState().activeTag === activeTag;

      setIsLoadingGoldPassSettings(true);
      setGoldPassSettingsLoadFailed(false);

      try {
        const settings = await getGoldPassBoostSettings(activeTag);
        if (requestIsCurrent()) setGoldPassSettings(settings);
      } catch {
        if (requestIsCurrent()) setGoldPassSettingsLoadFailed(true);
      } finally {
        if (requestIsCurrent()) setIsLoadingGoldPassSettings(false);
      }
    },
    [activeTag],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void loadGoldPassSettings(() => !cancelled);

      return () => {
        cancelled = true;
        goldPassLoadRequestRef.current += 1;
      };
    }, [loadGoldPassSettings]),
  );

  const loadReEngagementSettings = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const requestId = ++reEngagementLoadRequestRef.current;

      if (!activeTag) {
        setReEngagementSettings(null);
        setIsLoadingReEngagementSettings(false);
        setReEngagementSettingsLoadFailed(false);
        return;
      }

      const requestIsCurrent = () =>
        isCurrent() &&
        reEngagementLoadRequestRef.current === requestId &&
        useAccountStore.getState().activeTag === activeTag;

      setIsLoadingReEngagementSettings(true);
      setReEngagementSettingsLoadFailed(false);

      try {
        const settings = await getReEngagementBoostSettings(activeTag);
        if (requestIsCurrent()) setReEngagementSettings(settings);
      } catch {
        if (requestIsCurrent()) setReEngagementSettingsLoadFailed(true);
      } finally {
        if (requestIsCurrent()) setIsLoadingReEngagementSettings(false);
      }
    },
    [activeTag],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void loadReEngagementSettings(() => !cancelled);

      return () => {
        cancelled = true;
        reEngagementLoadRequestRef.current += 1;
      };
    }, [loadReEngagementSettings]),
  );

  useEffect(() => {
    setLocalNotificationsEnabled(getNotificationsEnabled());
  }, []);

  const saveGoldPassUpdates = async (updates: GoldPassBoostUpdates) => {
    if (!activeTag || !activeGoldPassSettings || isSavingGoldPassSettings) {
      return;
    }

    const nextSettings: GoldPassBoostSettings = {
      accountTag: activeTag,
      builderBoostPercent:
        updates.builderBoostPercent ??
        activeGoldPassSettings.builderBoostPercent,
      researchBoostPercent:
        updates.researchBoostPercent ??
        activeGoldPassSettings.researchBoostPercent,
    };

    if (
      nextSettings.builderBoostPercent ===
        activeGoldPassSettings.builderBoostPercent &&
      nextSettings.researchBoostPercent ===
        activeGoldPassSettings.researchBoostPercent
    ) {
      return;
    }

    setIsSavingGoldPassSettings(true);
    try {
      await persistGoldPassBoostSettings(nextSettings);
      if (useAccountStore.getState().activeTag === activeTag) {
        setGoldPassSettings(nextSettings);
      }
    } catch {
      Alert.alert(
        "Couldn't save Gold Pass settings",
        "Your saved percentages haven't changed. Please try again.",
      );
    } finally {
      setIsSavingGoldPassSettings(false);
    }
  };

  const saveReEngagementBoostDraft = async (draft: ReEngagementBoostDraft) => {
    const accountTag = activeTag;
    if (!accountTag || !activeReEngagementSettings || isSavingReEngagementSettings) {
      return;
    }

    const now = Date.now();
    const nextSettings: ReEngagementBoostSettings = {
      accountTag,
      builderBoostPercent: draft.builderBoostPercent,
      builderBoostExpiresAt:
        draft.builderBoostPercent > 0 && draft.builderDurationSeconds > 0
          ? now + draft.builderDurationSeconds * 1_000
          : null,
      researchBoostPercent: draft.researchBoostPercent,
      researchBoostExpiresAt:
        draft.researchBoostPercent > 0 && draft.researchDurationSeconds > 0
          ? now + draft.researchDurationSeconds * 1_000
          : null,
    };

    setIsSavingReEngagementSettings(true);
    try {
      await saveReEngagementBoostSettings(nextSettings);
      if (useAccountStore.getState().activeTag === accountTag) {
        setReEngagementSettings(nextSettings);
      }
    } catch {
      Alert.alert(
        "Couldn't save re-engagement boosts",
        "Your saved percentages and timers haven't changed. Please try again.",
      );
    } finally {
      setIsSavingReEngagementSettings(false);
    }
  };

  const deleteReEngagementBoosts = async (): Promise<boolean> => {
    const accountTag = activeTag;
    if (!accountTag || !activeReEngagementSettings || isSavingReEngagementSettings) {
      return false;
    }

    setIsSavingReEngagementSettings(true);
    try {
      await deleteReEngagementBoostSettings(accountTag);
      if (useAccountStore.getState().activeTag === accountTag) {
        setReEngagementSettings({
          accountTag,
          builderBoostPercent: 0,
          builderBoostExpiresAt: null,
          researchBoostPercent: 0,
          researchBoostExpiresAt: null,
        });
      }
      return true;
    } catch {
      Alert.alert(
        "Couldn't delete re-engagement boosts",
        "Your saved boosts haven't changed. Please try again.",
      );
      return false;
    } finally {
      setIsSavingReEngagementSettings(false);
    }
  };

  const handleBuilderSelect = async (count: number) => {
    if (!activeTag || !activeAccount) return;

    const current = activeAccount.builderCount;

    const busyBuilders = (await getAccountState(activeTag)).builders.home
      .length;

    if (count < busyBuilders) {
      setRequiredBuilders(busyBuilders);
      setShowBuilderErrorModal(true);
      return;
    }

    setLocalBuilderCount(count);

    if (count !== current) {
      await updateBuilderCount(activeTag, count);
      updateLocalBuilderCount(activeTag, count);
      track("builder_count_changed", {
        value: count,
        previous: current,
      });
      await loadAccounts();
      emitWidgetUpdate();
    }

    stopSmartWidgetScheduler();
  };

  const openSupport = async () => {
    const info = await buildSupportInfo();

    setDebugInfo(info);

    setShowSupport(true);
  };

  const copyTag = async () => {
    if (!profile?.playerTag) return;
    await Clipboard.setStringAsync(profile.playerTag);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const goToSync = () => {
    track("navigation", {
      from: "setting",
      to: "upload-json",
      trigger: "sync",
    });
    router.push("/upload-json");
  };

  const onToggleNotifications = async (value: boolean) => {
    track("notifications_toggled", {
      enabled: value,
      source: "settings",
    });

    if (value) {      const granted = await requestNotificationPermissions();
      if (!granted) {
        setNotificationsEnabled(false);
        setLocalNotificationsEnabled(false);
        Alert.alert(
          "Notifications Disabled",
          "Please allow notifications in system settings.",
        );
        return;
      }

      setNotificationsEnabled(true);
      setLocalNotificationsEnabled(true);

      await resyncNotifications();
    } else {
      setNotificationsEnabled(false);
      setLocalNotificationsEnabled(false);
      await Notifications.cancelAllScheduledNotificationsAsync();
    }
  };

  const onRestorePurchases = async () => {
    const restored = await restorePurchases();

    if (restored) {
      usePremiumStore.getState().setPremium(true);

      Alert.alert("Restored", "Chief access restored successfully.");
    } else {
      Alert.alert("No Purchase Found", "No previous Chief purchase was found.");
    }
  };

  const runTest = async (type: "BUILDER" | "LAB" | "PET", delayMs: number) => {
    if (!activeTag) return;

    const result = await insertTestUpgrade({
      tag: activeTag,
      type,
      delayMs,
    });
    console.log(`result${type.toLowerCase()}: `, result);

    await resyncNotifications();
  };

  const activeColor =
    accounts.find((a) => a.tag === profile?.playerTag)?.color ?? GOLD;

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <ChiefCard />

        <ClerkAccountSection
          onSignOut={() => setShowSignOutModal(true)}
          onDeleteAccount={async (deleteClerkUser) => {
            const ownerContext = captureAuthenticatedOwnerContext();
            for (const account of useAccountStore.getState().accounts) {
              deleteWidgetCaches(account.tag);
            }
            stopSmartWidgetScheduler();
            await Notifications.cancelAllScheduledNotificationsAsync();

            // If cloud sync is configured, require its authenticated client before deleting anything.
            if (ENV.SUPABASE.URL && ENV.SUPABASE.PUBLISHABLE_KEY && !supabaseClient) {
              throw new Error("SUPABASE_CLIENT_UNAVAILABLE");
            }

            // Remove app-owned data while the Clerk JWT is still valid for RLS.
            await deleteClashOneAccountData(supabaseClient, ownerContext);
            await deleteClerkUser();

            clearAuthenticatedOwnerContext(ownerContext);
            useAccountStore.getState().resetForOwner(null);
            emitWidgetUpdate();
          }}
        />

        <Section title="Cloud backup">
          <Row
            title="Backup status"
            icon="cloud-done-outline"
            iconColor={
              progressionSyncRecord?.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT" || progressionSyncRecord?.errorCode === "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE"
                ? RED
                : colors.gold
            }
            subtitle={
              progressionSyncStatusFailed
                ? "Couldn't read backup status. Your local progress is unchanged."
                : !activeTag
                  ? "Add a village to enable cloud backup"
                  : progressionSyncRecord?.restoreDeferred
                  ? "Restore skipped — cloud backup preserved; uploads paused until you choose what to keep"
                  : progressionSyncRecord?.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT"
                    ? "Backup conflict — automatic uploads are paused to protect both versions"
                    : progressionSyncRecord?.errorCode === "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE"
                      ? "Cloud backup needs review — automatic uploads are paused because its state could not be verified"
                      : progressionSyncRecord && progressionSyncRecord.generation > progressionSyncRecord.syncedGeneration
                        ? progressionSyncRecord.retryAtMs
                          ? `Backup retry scheduled for ${new Date(progressionSyncRecord.retryAtMs).toLocaleString()}`
                          : "Backup pending"
                        : progressionSyncRecord?.lastSyncedAtMs
                          ? `Backed up ${new Date(progressionSyncRecord.lastSyncedAtMs).toLocaleString()}`
                          : "Waiting for the first backup"
            }
          />
          {ownerProgressionSyncRecords.filter((item) => item.playerTag !== activeTag && (item.restoreDeferred || item.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT" || item.errorCode === "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE")).length > 0 && (
            <Row title="Other villages need review" subtitle={`${ownerProgressionSyncRecords.filter((item) => item.playerTag !== activeTag && (item.restoreDeferred || item.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT" || item.errorCode === "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE")).length} other village(s) have a paused backup`} icon="alert-circle-outline" iconColor={RED} />
          )}
          {!progressionSyncRecord?.restoreDeferred && progressionSyncRecord?.errorCode !== "PROGRESSION_SNAPSHOT_CONFLICT" && progressionSyncRecord?.errorCode !== "PROGRESSION_SNAPSHOT_UNRESOLVED_CLOUD_STATE" && progressionSyncRecord && progressionSyncRecord.generation > progressionSyncRecord.syncedGeneration && (
          <Row
            title={isRetryingProgressionSync ? "Checking backup…" : "Retry backup"}
            subtitle="Check cloud availability and retry pending uploads"
            icon="refresh-outline"
            onPress={() => void retryProgressionSync()}
            value={!supabaseClient ? "Unavailable" : undefined}
          />
          )}
          {progressionSyncRecord && (progressionSyncRecord.errorCode === "PROGRESSION_SNAPSHOT_CONFLICT" || progressionSyncRecord.restoreDeferred) && (
            <Row
              title={progressionSyncRecord.restoreDeferred ? "Review skipped restore" : "Resolve backup conflict"}
              subtitle="Compare both versions before restoring or replacing the cloud copy"
              icon="warning-outline"
              iconColor={RED}
              chevron
              onPress={resolveProgressionConflict}
            />
          )}
        </Section>

        <Section title="Game tools">
          <Row
            title="Magic Items"
            subtitle="Track potions, snacks, books and hammers"
            leading={
              <View style={[styles.iconChip, { backgroundColor: `${colors.gold}26` }]}>
                <Image
                  source={{ uri: `${ENV.CDN_BASE}/v2/home/other/magic-inventory.png` }}
                  style={{ width: 24, height: 24 }}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                />
              </View>
            }
            chevron
            onPress={() => router.push("/magic-items")}
          />
        </Section>

        {/* ── Active village ── */}
        <Section title="Active village">
          {profile?.playerTag ? (
            <Row
              title={profile.playerName ?? "Village"}
              leading={
                <View style={styles.thWrap}>
                  {profile.townHallLevel ? (
                    <Image
                      source={{
                        uri: resolveEntityIcon(1000001, {
                          village: "home",
                          level: profile.townHallLevel,
                        }),
                      }}
                      style={styles.thIcon}
                      contentFit="contain"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <Ionicons name="person" size={18} color="#64748b" />
                  )}
                  <View
                    style={[styles.colorDot, { backgroundColor: activeColor }]}
                  />
                </View>
              }
              titleAccessory={
                isPremium ? (
                  <View style={styles.chiefPill}>
                    <Text style={styles.chiefPillText}>Chief</Text>
                  </View>
                ) : undefined
              }
              subtitle={
                <View style={styles.metaRow}>
                  <Text style={styles.rowSubtitle}>{profile.playerTag}</Text>

                  {typeof profile.trophies === "number" && (
                    <View style={styles.trophyRow}>
                      <Image
                        source={{
                          uri: `${ENV.CDN_BASE}/entities/other/trophy.png`,
                        }}
                        style={styles.trophyIcon}
                        contentFit="contain"
                      />
                      <Text style={styles.rowSubtitle}>{profile.trophies}</Text>
                    </View>
                  )}

                  {!!profile.expLevel && <XPBadge level={profile.expLevel} />}
                </View>
              }
              right={
                <View style={styles.activeVillageActions}>
                  <GoldPassBoostButton
                    settings={activeGoldPassSettings}
                    expanded={showGoldPassPopover}
                    onPress={() => setShowGoldPassPopover((visible) => !visible)}
                  />
                  <ReEngagementBoostButton
                    expanded={showReEngagementPopover}
                    disabled={!activeTag}
                    onPress={() =>
                      setShowReEngagementPopover((visible) => !visible)
                    }
                  />
                  <IconButton
                    icon={copied ? "checkmark" : "copy-outline"}
                    color={copied ? "#22c55e" : "#94a3b8"}
                    label={copied ? "Tag copied" : "Copy player tag"}
                    onPress={copyTag}
                  />
                </View>
              }
            />
          ) : (
            <Row
              icon="person-outline"
              iconColor="#64748b"
              title="No village connected"
              subtitle="Import village JSON to get started"
              right={
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/upload-json")}
                  style={({ pressed }) => [
                    styles.connectButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.connectButtonText}>Connect</Text>
                </Pressable>
              }
            />
          )}

          {!!profile?.playerTag && showGoldPassPopover && (
            <GoldPassBoostQuickPanel
              visible={showGoldPassPopover}
              settings={activeGoldPassSettings}
              loading={isLoadingGoldPassSettings}
              loadFailed={goldPassSettingsLoadFailed}
              saving={isSavingGoldPassSettings}
              onClose={() => setShowGoldPassPopover(false)}
              onRetry={() => void loadGoldPassSettings()}
              onSetBoth={(percent) =>
                void saveGoldPassUpdates({
                  builderBoostPercent: percent,
                  researchBoostPercent: percent,
                })
              }
              onSetBuilder={(percent) =>
                void saveGoldPassUpdates({ builderBoostPercent: percent })
              }
              onSetResearch={(percent) =>
                void saveGoldPassUpdates({ researchBoostPercent: percent })
              }
            />
          )}

          {!!profile?.playerTag && showReEngagementPopover && (
            <ReEngagementBoostQuickPanel
              visible={showReEngagementPopover}
              settings={activeReEngagementSettings}
              loading={isLoadingReEngagementSettings}
              loadFailed={reEngagementSettingsLoadFailed}
              saving={isSavingReEngagementSettings}
              onClose={() => setShowReEngagementPopover(false)}
              onRetry={() => void loadReEngagementSettings()}
              onSave={(draft) => void saveReEngagementBoostDraft(draft)}
              onDelete={deleteReEngagementBoosts}
            />
          )}

          {!!profile?.playerTag && (
            <Row
              title="Builders"
              leading={
                <View style={[styles.iconChip, { backgroundColor: "#f9731626" }]}>
                  <Image
                    source={{ uri: `${ENV.CDN_BASE}/v2/home/other/builder-head.png` }}
                    style={{ width: 24, height: 24 }}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                  />
                </View>
              }
              right={
                <View style={styles.stepper}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove a builder"
                    disabled={
                      !activeAccount || localBuilderCount <= MIN_BUILDERS
                    }
                    hitSlop={6}
                    onPress={() => handleBuilderSelect(localBuilderCount - 1)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      (!activeAccount || localBuilderCount <= MIN_BUILDERS) &&
                        styles.stepButtonDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons name="remove" size={18} color={colors.textPrimary} />
                  </Pressable>

                  <Text style={styles.stepValue}>{localBuilderCount}</Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add a builder"
                    disabled={
                      !activeAccount || localBuilderCount >= MAX_BUILDERS
                    }
                    hitSlop={6}
                    onPress={() => handleBuilderSelect(localBuilderCount + 1)}
                    style={({ pressed }) => [
                      styles.stepButton,
                      (!activeAccount || localBuilderCount >= MAX_BUILDERS) &&
                        styles.stepButtonDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons name="add" size={18} color={colors.textPrimary} />
                  </Pressable>
                </View>
              }
            />
          )}

          {!!profile?.playerTag && (
            <Row
              icon="sync"
              title="Sync village data"
              subtitle={
                lastSync
                  ? `Last synced ${formatTimeAgo(lastSync)}`
                  : "Never synced"
              }
              chevron
              onPress={goToSync}
            />
          )}
        </Section>

        {/* ── All villages ── */}
        <Section
          title="Villages"
          footer="Tap the phone icon to show a village on your home screen widget. Long-press a village to remove it."
        >
          {accounts.length === 0 && (
            <Row
              icon="people-outline"
              iconColor="#64748b"
              title="No villages added yet"
            />
          )}

          {accounts.map((acc) => {
            const isActive = acc.tag === profile?.playerTag;
            const isWidgetAccount = widgetTag === acc.tag;

            return (
              <Row
                key={acc.tag}
                title={acc.name}
                subtitle={`TH${acc.townhall} • ${acc.tag}`}
                accessibilityLabel={
                  isActive ? `${acc.name}, active` : `Switch to ${acc.name}`
                }
                leading={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Change color for ${acc.name}`}
                    hitSlop={6}
                    onPress={() => setEditColorFor(acc)}
                    style={[
                      styles.avatar,
                      { borderColor: acc.color },
                      isActive && { backgroundColor: acc.color + "26" },
                    ]}
                  >
                    <Text style={[styles.avatarText, { color: acc.color }]}>
                      {acc.name.slice(0, 2).toUpperCase()}
                    </Text>
                    <View style={styles.editBadge}>
                      <Ionicons name="pencil" size={8} color="#0f172a" />
                    </View>
                  </Pressable>
                }
                titleAccessory={
                  isActive ? (
                    <View
                      style={[
                        styles.activePill,
                        { backgroundColor: acc.color + "26" },
                      ]}
                    >
                      <Text
                        style={[styles.activePillText, { color: acc.color }]}
                      >
                        Active
                      </Text>
                    </View>
                  ) : undefined
                }
                right={
                  <View style={styles.accountActions}>
                    <IconButton
                      icon="phone-portrait-outline"
                      active={isWidgetAccount}
                      label={
                        isWidgetAccount
                          ? "Widget village"
                          : `Show ${acc.name} on widget`
                      }
                      onPress={() => {
                        track("widget_account_selected", {
                          total_accounts: accounts.length,
                          is_switching: acc.tag !== widgetTag,
                          account_position: accounts.findIndex(
                            (a) => a.tag === acc.tag,
                          ),
                        });

                        setWidgetAccount(acc.tag);
                        emitWidgetUpdate();
                      }}
                    />
                    <IconButton
                      icon="trash-outline"
                      label={`Remove ${acc.name}`}
                      onPress={() => setAccountToDelete(acc)}
                    />
                  </View>
                }
                onPress={() => {
                  if (!isActive) {
                    track("account_switched", {
                      from_index: accounts.findIndex(
                        (a) => a.tag === activeTag,
                      ),
                      to_index: accounts.findIndex((a) => a.tag === acc.tag),
                    });

                    switchAccount(acc.tag);
                  }
                }}
                onLongPress={() => setAccountToDelete(acc)}
              />
            );
          })}

          <Row
            icon="add"
            title="Add village"
            chevron
            onPress={() => {
              track("navigation", {
                from: "settings",
                to: "add-account",
                trigger: "add_account_button",
              });
              router.push("/add-account");
            }}
          />
        </Section>

        {/* ── Appearance ── */}
        <Section title="Appearance">
          <Row
            icon="color-palette-outline"
            title="App theme"
            subtitle="Choose how Clash One looks on this device"
            right={
              <View style={{ flexDirection: "row", gap: 4, padding: 3, borderRadius: 10, backgroundColor: colors.background }}>
                {(["system", "light", "dark"] as const).map((scheme) => {
                  const selected = colorScheme === scheme;
                  return (
                    <Pressable
                      key={scheme}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={
                        scheme === "system"
                          ? "Use system theme"
                          : scheme === "dark"
                            ? "Use dark theme"
                            : "Use light theme"
                      }
                      onPress={() => {
                        setColorScheme(scheme);
                        emitWidgetUpdate();
                      }}
                      style={{
                        minWidth: 48,
                        paddingHorizontal: 9,
                        paddingVertical: 7,
                        borderRadius: 8,
                        alignItems: "center",
                        backgroundColor: selected ? colors.gold : "transparent",
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "700", color: selected ? "#0f172a" : colors.textSecondary }}>
                        {scheme === "system" ? "System" : scheme === "dark" ? "Dark" : "Light"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            }
          />
        </Section>

        {/* ── Notifications ── */}
        <Section title="Notifications">
          <Row
            icon="notifications"
            title="Upgrade alerts"
            subtitle="Notify me when upgrades finish"
            right={
              <Switch
                value={localNotificationsEnabled}
                onValueChange={onToggleNotifications}
                trackColor={{ false: "#334155", true: GOLD }}
                thumbColor={localNotificationsEnabled ? "#0f172a" : "#cbd5e1"}
              />
            }
          />
        </Section>

        {/* ── Dev ── */}
        {__DEV__ && (
          <Section title="Developer">
            <Row
              icon="hammer"
              iconColor="#0ea5e9"
              title="Test builder alert"
              value="5s"
              onPress={() => runTest("BUILDER", 5000)}
            />
            <Row
              icon="flask"
              iconColor="#8b5cf6"
              title="Test lab alert"
              value="8s"
              onPress={() => runTest("LAB", 8000)}
            />
            <Row
              icon="paw"
              iconColor="#ec4899"
              title="Test pet alert"
              value="12s"
              onPress={() => runTest("PET", 12000)}
            />
            <Row
              icon="close-circle"
              destructive
              title="Cancel all scheduled"
              onPress={async () => {
                await Notifications.cancelAllScheduledNotificationsAsync();
              }}
            />
          </Section>
        )}

        {/* ── Share & review ── */}
        <Section title="Share & review">
          <Row
            icon="share-social-outline"
            iconColor="#38bdf8"
            title="Share Clash One"
            subtitle="Tell your friends about the app"
            chevron
            onPress={async () => {
              if (!ENV.APP_LINK) {
                Alert.alert("App link unavailable", "The app store link hasn't been configured yet.");
                return;
              }

              try {
                await Share.share({
                  message: `Check out Clash One, the Clash of Clans companion app: ${ENV.APP_LINK}`,
                });
              } catch {
                Alert.alert("Couldn't share app", "Please try sharing Clash One again.");
              }
            }}
          />
          <Row
            icon="star-outline"
            iconColor={GOLD}
            title="Rate Clash One"
            subtitle="Enjoying the app? Leave a review"
            chevron
            onPress={async () => {
              if (!ENV.APP_LINK) {
                Alert.alert("App link unavailable", "The app store link hasn't been configured yet.");
                return;
              }

              try {
                await Linking.openURL(ENV.APP_LINK);
              } catch {
                Alert.alert("Couldn't open Play Store", "Please try opening the app listing again.");
              }
            }}
          />
        </Section>

        {/* ── Support ── */}
        <Section title="Support">
          <Row
            icon="chatbubble-ellipses-outline"
            iconColor="#38bdf8"
            title="Help & feedback"
            subtitle="Contact us and view debug info"
            chevron
            onPress={openSupport}
          />
          <Row
            icon="refresh-outline"
            iconColor="#22c55e"
            title="Restore purchases"
            subtitle="Restore Chief on this device"
            onPress={onRestorePurchases}
          />
        </Section>

        {/* ── About ── */}
        <Section title="About">
          <Row
            icon="shield-checkmark-outline"
            iconColor="#94a3b8"
            title="Privacy policy"
            chevron
            onPress={() => router.push("/privacy")}
          />
          <Row
            icon="document-text-outline"
            iconColor="#94a3b8"
            title="Terms of Service"
            chevron
            onPress={() => router.push("/terms")}
          />
          <Row
            icon="trash-outline"
            iconColor="#94a3b8"
            title="Request account deletion"
            chevron
            onPress={() => router.push("/delete-account")}
          />
          <Row
            icon="open-outline"
            iconColor="#94a3b8"
            title="Supercell fan content policy"
            onPress={() =>
              Linking.openURL("https://supercell.com/en/fan-content-policy/")
            }
          />
        </Section>

        {/* ── Danger zone ── */}
        <Section title="Danger zone">
          {!!profile?.playerTag && (
            <Row
              icon="refresh-outline"
              destructive
              title="Reset village"
              subtitle="Unlink the player tag and clear tracked upgrades"
              onPress={() => setShowResetAccountModal(true)}
            />
          )}
          <Row
            icon="trash-outline"
            destructive
            title="Clear tracked upgrades"
            subtitle="Keeps your village"
            onPress={() => setShowClearUpgradesModal(true)}
          />
        </Section>

        {/* ── Footer ── */}
        <View style={styles.footer}>
          <Text style={styles.footerTitle}>
            Clash One <Text style={styles.footerVersion}>
              v{Application.nativeApplicationVersion}
            </Text>
          </Text>
          <Text style={styles.footerText}>
            Unofficial companion app for Clash of Clans. Not affiliated with,
            endorsed, or sponsored by Supercell.
          </Text>
        </View>
      </ScrollView>

      {/* Color picker */}
      <Modal
        visible={!!editColorFor}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setEditColorFor(null)}
      >
        <View style={styles.sheetOverlay}>
          <Pressable
            accessibilityLabel="Close color picker"
            style={styles.sheetBackdrop}
            onPress={() => setEditColorFor(null)}
          />

          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.sheetHandle} />

            <Text style={styles.sheetTitle}>Village color</Text>
            <Text style={styles.sheetSubtitle}>{editColorFor?.name}</Text>

            {[ACCOUNT_COLORS.slice(0, 4), ACCOUNT_COLORS.slice(4)].map(
              (row, rowIndex) => (
                <View key={rowIndex} style={styles.colorRow}>
                  {row.map((color) => {
                    const selected = editColorFor?.color === color;

                    return (
                      <Pressable
                        key={color}
                        accessibilityRole="button"
                        accessibilityLabel={`Use color ${color}`}
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.colorSwatch,
                          { backgroundColor: color },
                          selected && styles.colorSwatchActive,
                          pressed && styles.pressed,
                        ]}
                        onPress={async () => {
                          track("account_color_changed", {
                            account: editColorFor!.tag,
                          });

                          await updateAccountColor(editColorFor!.tag, color);

                          setEditColorFor(null);

                          await loadAccounts();

                          emitWidgetUpdate();
                        }}
                      >
                        {selected && (
                          <Ionicons
                            name="checkmark"
                            size={22}
                            color="#0f172a"
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ),
            )}
          </View>
        </View>
      </Modal>

      <SupportModal
        visible={showSupport}
        onClose={() => setShowSupport(false)}
        debugInfo={debugInfo}
      />

      {/* Sign Out Modal */}
      <ConfirmModal
        visible={showSignOutModal}
        title="Sign out of Clash One?"
        message="This signs out your current Clash One login on this device. Your locally saved village data will remain on this device."
        confirmText="Sign out"
        destructive
        onCancel={() => setShowSignOutModal(false)}
        onConfirm={async () => {
          const ownerContext = (() => {
            try {
              return captureAuthenticatedOwnerContext();
            } catch {
              return null;
            }
          })();
          const ownerUserId = ownerContext?.ownerUserId ?? null;
          if (ownerContext) {
            // Remove the previous owner's cached widget payloads before sign-out.
            for (const account of useAccountStore.getState().accounts) {
              deleteWidgetCaches(account.tag);
            }
            // Clear the in-memory owner before Clerk begins sign-out. Headless
            // tasks cannot reuse this identity after the foreground session ends.
            clearAuthenticatedOwnerContext(ownerContext);
            useAccountStore.getState().resetForOwner(null);
            emitWidgetUpdate();
          }

          try {
            if (ownerUserId) {
              await Notifications.cancelAllScheduledNotificationsAsync();
            }
            await signOut();
            setShowSignOutModal(false);
          } catch {
            if (ownerUserId) {
              // Restore local access if Clerk rejected the sign-out request.
              setAuthenticatedOwnerId(ownerUserId);
              useAccountStore.getState().resetForOwner(ownerUserId);
              emitWidgetUpdate();
              await resyncNotifications();
            }
            setShowSignOutModal(false);
            Alert.alert("Couldn't sign out", "Please try again.");
          }
        }}
      />

      {/* Reset Account Modal */}
      <ConfirmModal
        visible={showResetAccountModal}
        title="Reset Account?"
        message="This will remove your saved player tag and all tracked upgrades."
        confirmText="Reset"
        destructive
        onCancel={() => setShowResetAccountModal(false)}
        onConfirm={async () => {
          if (!activeTag) return;

          try {
            await resetVillageData(activeTag);
            deleteWidgetCaches(activeTag);
            const resetProfile = resetPlayerProfile(activeTag, {
              playerName: activeAccount?.name ?? profile?.playerName ?? "Chief",
              townHallLevel: activeAccount?.townhall ?? 1,
              normalBuilderCount:
                profile?.normalBuilderCount ?? activeAccount?.builderCount ?? 1,
              builderBaseBuilderCount:
                profile?.builderBaseBuilderCount ??
                activeAccount?.builderBaseBuilderCount ??
                1,
            });
            setProfile(activeTag, resetProfile);
            clearLastSync(activeTag);
            setShowResetAccountModal(false);
            await resyncNotifications();
            emitWidgetUpdate();
            startSmartWidgetScheduler();
          } catch (error) {
            console.error("[SETTINGS] Failed to reset village:", error);
            Alert.alert(
              "Couldn't reset village",
              "Your village data hasn't been fully reset. Please try again.",
            );
          }
        }}
      />

      {/* Clear Upgrades Modal */}
      <ConfirmModal
        visible={showClearUpgradesModal}
        title="Clear All Upgrades?"
        message="This will remove all tracked upgrades but keep your village."
        confirmText="Clear"
        destructive        onCancel={() => setShowClearUpgradesModal(false)}
        onConfirm={async () => {
          if (!activeTag) return;

          try {
            await clearTrackedUpgrades(activeTag);
            deleteWidgetCaches(activeTag);
            setShowClearUpgradesModal(false);
            await resyncNotifications();
            emitWidgetUpdate();
            startSmartWidgetScheduler();
          } catch (error) {
            console.error("[SETTINGS] Failed to clear tracked upgrades:", error);
            Alert.alert(
              "Couldn't clear upgrades",
              "Your tracked upgrades haven't been cleared. Please try again.",
            );
          }
        }}
      />

      {/* Delete Account Modal */}
      <ConfirmModal
        visible={!!accountToDelete}
        title={`Remove ${accountToDelete?.name}?`}
        message="This village will be removed. Your upgrade data for this village will also be deleted."
        confirmText="Remove"
        destructive
        onCancel={() => setAccountToDelete(null)}
        onConfirm={async () => {
          if (!accountToDelete) return;

          try {
            await removeAccount(accountToDelete.tag);
            track("account_removed", {
              total_accounts_before: accounts.length - 1,
            });
            await resyncNotifications();
            setAccountToDelete(null);
            await loadAccounts();
            emitWidgetUpdate();
            startSmartWidgetScheduler();
          } catch (error) {
            console.error("[SETTINGS] Failed to remove village:", error);
            Alert.alert(
              "Couldn't remove village",
              "The village hasn't been fully removed. Please try again.",
            );
          }
        }}
      />
      <ConfirmModal
        visible={showBuilderErrorModal}
        title="Cannot Reduce Builders"
        message={`You currently have ${requiredBuilders} active upgrades running.

Reduce builders only after some upgrades complete.`}
        confirmText="Got it"
        onCancel={() => setShowBuilderErrorModal(false)}
        onConfirm={() => setShowBuilderErrorModal(false)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  scrollContent: {
    paddingBottom: 90,
  },

  pressed: {
    opacity: 0.6,
  },

  // ── Header ──────────────────────────────────────────────
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 6,
  },

  headerTitle: {
    color: colors.gold,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
  },

  // ── Section + group ─────────────────────────────────────
  section: {
    marginTop: 18,
  },

  sectionTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
    marginBottom: 6,
    marginHorizontal: 20,
  },

  sectionFooter: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: 6,
    marginHorizontal: 20,
  },

  group: {
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderMuted,
    marginLeft: 58, // 14 padding + 32 icon + 12 gap
  },

  // ── Row ─────────────────────────────────────────────────
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },

  rowPressed: {
    backgroundColor: "rgba(255, 255, 255, 0.035)",
  },
  activeVillageActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  iconChip: {
    width: 32,
    height: 32,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },

  rowText: {
    flex: 1,
    gap: 2,
  },

  rowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  rowTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },

  rowSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: "500",
  },

  rowValue: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: "600",
  },

  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },

  // ── Active village ──────────────────────────────────────
  thWrap: {
    width: 32,
    height: 32,
    justifyContent: "center",
    alignItems: "center",
  },

  thIcon: {
    width: 32,
    height: 32,
  },

  colorDot: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.surface,
  },

  chiefPill: {
    backgroundColor: GOLD,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },

  chiefPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#0f172a",
  },

  trophyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },

  trophyIcon: {
    width: 13,
    height: 13,
  },

  connectButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(251, 191, 36, 0.14)",
  },

  connectButtonText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.gold,
  },

  // ── Stepper ─────────────────────────────────────────────
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.background,
    borderRadius: 10,
    padding: 3,
  },

  stepButton: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.borderMuted,
    justifyContent: "center",
    alignItems: "center",
  },

  stepButtonDisabled: {
    opacity: 0.35,
  },

  stepValue: {
    minWidth: 32,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "800",
    color: colors.textPrimary,
  },

  // ── Villages ────────────────────────────────────────────
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    backgroundColor: colors.background,
    justifyContent: "center",
    alignItems: "center",
  },

  avatarText: {
    fontSize: 11,
    fontWeight: "800",
  },

  editBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 4,
    backgroundColor: colors.gold,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: colors.surface,
  },

  activePill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
  },

  activePillText: {
    fontSize: 11,
    fontWeight: "700",
  },

  accountActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.background,
    justifyContent: "center",
    alignItems: "center",
  },

  iconButtonActive: {
    backgroundColor: GOLD,
  },

  // ── Footer ──────────────────────────────────────────────
  footer: {
    alignItems: "center",
    marginTop: 28,
    paddingHorizontal: 32,
    gap: 6,
  },

  footerTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: GOLD,
  },

  footerVersion: {
    fontSize: 12,
    fontWeight: "600",
    color: "#94a3b8",
  },

  footerText: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    textAlign: "center",
  },

  // ── Color picker sheet ──────────────────────────────────
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },

  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },

  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 24,
    paddingTop: 12,
  },

  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    backgroundColor: colors.slate,
    borderRadius: 2,
    marginBottom: 18,
  },

  sheetTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#f1f5f9",
  },

  sheetSubtitle: {
    fontSize: 13,
    color: "#94a3b8",
    marginTop: 2,
    marginBottom: 20,
  },

  colorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },

  colorSwatch: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
  },

  colorSwatchActive: {
    borderWidth: 3,
    borderColor: colors.textBright,
  },
});