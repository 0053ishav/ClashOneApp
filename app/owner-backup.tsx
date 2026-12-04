import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useHomeColors } from "@/theme/useHomeColors";
import { ConfirmModal } from "@/components/ConfirmModal";
import { useOptionalSupabaseClient } from "@/provider/supabaseProvider";
import { assertAuthenticatedOwnerContext, captureAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { useAccountStore } from "@/stores/accountStore";
import { clearActiveAccount } from "@/storage/activeAccount";
import { inspectOwnerProgressionBackup, type OwnerProgressionBackupInspection } from "@/services/sync/ownerProgressionBackupReadService";
import { restoreOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupRestoreService";
import {
  deferOwnerProgressionBackupRestore,
  getOwnerProgressionBackupSyncState,
  resolveOwnerProgressionBackupUsingLocal,
} from "@/services/sync/ownerProgressionBackupSyncStateService";
import { runAutomaticProgressionSync } from "@/services/sync/automaticProgressionSyncCoordinator";
import { exportLocalOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupExporter";
import type { OwnerProgressionBackupStateV1 } from "@/services/sync/ownerProgressionBackupContract";

function countVillageProgression(account: { progression: {
  structureInstances: readonly unknown[];
  plannerPlans: readonly unknown[];
  plannerPlanItems: readonly unknown[];
  upgrades: readonly unknown[];
  entities: readonly unknown[];
  buildingProgress: readonly unknown[];
  magicItemInventory: readonly unknown[];
  activeMagicEffects: readonly unknown[];
  magicItemUsageEvents: readonly unknown[];
  importedBoosts: unknown;
  goldPassSettings: unknown;
  reEngagementBoostSettings: unknown;
} }): number {
  const state = account.progression;
  return state.structureInstances.length + state.plannerPlans.length +
    state.plannerPlanItems.length + state.upgrades.length + state.entities.length +
    state.buildingProgress.length + state.magicItemInventory.length +
    state.activeMagicEffects.length + state.magicItemUsageEvents.length +
    Number(state.importedBoosts !== null) + Number(state.goldPassSettings !== null) +
    Number(state.reEngagementBoostSettings !== null);
}
type BackupConfirmation = {
  title: string;
  message: string;
  confirmText: string;
  onConfirm: () => void;
};

export default function OwnerBackupScreen() {
  const colors = useHomeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const client = useOptionalSupabaseClient();
  const accounts = useAccountStore((state) => state.accounts);
  const loadAccounts = useAccountStore((state) => state.loadAccounts);
  const loadActiveAccount = useAccountStore((state) => state.loadActiveAccount);
  const switchAccount = useAccountStore((state) => state.switchAccount);
  const activeTag = useAccountStore((state) => state.activeTag);
  const [inspection, setInspection] = useState<OwnerProgressionBackupInspection | null>(null);
  const [localPreview, setLocalPreview] = useState<OwnerProgressionBackupStateV1 | null>(null);
  const [ownerSyncErrorCode, setOwnerSyncErrorCode] = useState<string | null>(null);
  const [ownerRestoreDeferred, setOwnerRestoreDeferred] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<BackupConfirmation | null>(null);

  const loadBackup = useCallback(async () => {
    if (!client) {
      setError("Cloud backup is unavailable. Check your connection and try again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      const [result, syncState, localSnapshot] = await Promise.all([
        inspectOwnerProgressionBackup(client),
        getOwnerProgressionBackupSyncState(),
        exportLocalOwnerProgressionBackup(),
      ]);
      assertAuthenticatedOwnerContext(ownerContext);
      setInspection(result);
      setLocalPreview(localSnapshot.state);
      setOwnerSyncErrorCode(syncState.errorCode);
      setOwnerRestoreDeferred(syncState.restoreDeferred);
      if (result.status === "not_found" && !syncState.errorCode && !syncState.restoreDeferred && syncState.cloudRevision === null) {
        router.replace(result.localVillageCount > 0 ? "/(tabs)" : "/add-account");
      }
    } catch {
      setError("We couldn't inspect the backup. Your local villages have not been changed.");
    } finally {
      setBusy(false);
    }
  }, [client, router]);

  useEffect(() => {
    void loadBackup();
  }, [loadBackup]);

  const cloudAccounts = inspection?.status === "available"
    ? inspection.backup.state.accounts
    : [];
  const cloudTags = new Set(cloudAccounts.map((account) => account.playerTag));
  const localAccountsPreview = localPreview?.accounts ?? [];
  const localOnlyCount = localAccountsPreview.filter((account) => !cloudTags.has(account.playerTag)).length;
  const localProgressionCount = localAccountsPreview.reduce((total, account) => total + countVillageProgression(account), 0);
  const cloudProgressionCount = cloudAccounts.reduce((total, account) => total + countVillageProgression(account), 0);

  const finish = async () => {
    await loadAccounts();
    const currentTags = useAccountStore.getState().accounts.map((account) => account.tag);
    if (activeTag && currentTags.includes(activeTag)) {
      await loadActiveAccount();
    } else if (currentTags[0]) {
      await switchAccount(currentTags[0]);
    } else {
      clearActiveAccount();
      await loadActiveAccount();
    }
    router.replace(currentTags.length > 0 ? "/(tabs)" : "/add-account");
  };

  const restoreAllVillages = () => {
    if (!client || inspection?.status !== "available") return;
    const { backup } = inspection;
    const message =
      "This replaces the linked-village list and progression on this device with the complete cloud backup. " +
      localOnlyCount + " local-only village(s) and " + localProgressionCount + " local progression records will be removed. " +
      "The cloud backup contains " + cloudAccounts.length + " village(s) and " + cloudProgressionCount + " progression records. Every cloud village is restored in one local transaction. " +
      "There is no merge and this does not change the cloud copy.";

    setConfirmation({
      title: "Restore the entire owner backup?",
      message,
      confirmText: "Restore all villages",
      onConfirm: () => {
        setConfirmation(null);
        void (async () => {
          setBusy(true);
          setError(null);
          try {
            const ownerContext = captureAuthenticatedOwnerContext();
            await restoreOwnerProgressionBackup({
              client,
              expectedCloudRevision: backup.revision,
              confirmedState: backup.state,
            });
            assertAuthenticatedOwnerContext(ownerContext);
            await finish();
          } catch {
            setError("Restore was not completed. Your local backup remains unchanged. The cloud revision may have changed; inspect it again.");
            await loadBackup();
          } finally {
            setBusy(false);
          }
        })();
      },
    });;
  };

  const keepThisDevice = async () => {
    if (!client || !inspection || inspection.status !== "available") return;
    const revision = inspection.backup.revision;
    setBusy(true);
    setError(null);
    try {
      const localBackup = await exportLocalOwnerProgressionBackup();
      const localCount = localBackup.state.accounts.reduce(
        (total, account) => total + countVillageProgression(account),
        0,
      );
      const cloudCount = cloudAccounts.reduce(
        (total, account) => total + countVillageProgression(account),
        0,
      );
      if (localCount === 0 && cloudCount > 0) {
        setError("This device has no progression data to replace the cloud backup. Restore the cloud version instead so it is not overwritten by empty villages.");
        return;
      }
      const message =
        "This uploads all " + localBackup.state.accounts.length +
        " local village(s) with " + localCount + " progression records and replaces cloud revision " +
        revision + " containing " + cloudAccounts.length + " village(s) and " + cloudCount +
        " progression records. Cloud-only villages are not merged."; 
      setConfirmation({
        title: "Replace the cloud backup?",
        message,
        confirmText: "Keep this device",
        onConfirm: () => {
          setConfirmation(null);
          void (async () => {
            setBusy(true);
            try {
              const ownerContext = captureAuthenticatedOwnerContext();
              await resolveOwnerProgressionBackupUsingLocal(revision);
              assertAuthenticatedOwnerContext(ownerContext);
              const summary = await runAutomaticProgressionSync(client);
              assertAuthenticatedOwnerContext(ownerContext);
              if (summary.uploaded < 1 || summary.conflicted > 0 || summary.failed > 0) {
                throw new Error("OWNER_BACKUP_UPLOAD_NOT_CONFIRMED");
              }
              await finish();
            } catch {
              setError("The cloud backup was not replaced. Both versions remain protected. Retry after checking your connection.");
              await loadBackup();
            } finally {
              setBusy(false);
            }
          })();
        },
      });
    } catch {
      setError("Could not compare all local villages. The cloud backup has not been changed.");
    } finally {
      setBusy(false);
    }
  };

  const useLocalAsFirstOwnerBackup = () => {
    if (!client || accounts.length === 0) return;
    setConfirmation({
      title: "Use this device as the backup source?",
      message: "This clears the old restore deferral and checks for existing cloud village backups before creating a new owner backup. Existing cloud data will not be overwritten without another explicit choice.",
      confirmText: "Use this device",
      onConfirm: () => {
        setConfirmation(null);
        void (async () => {
          setBusy(true);
          setError(null);
          try {
            const ownerContext = captureAuthenticatedOwnerContext();
            await resolveOwnerProgressionBackupUsingLocal(null);
            assertAuthenticatedOwnerContext(ownerContext);
            const summary = await runAutomaticProgressionSync(client);
            assertAuthenticatedOwnerContext(ownerContext);
            if (summary.uploaded > 0 && summary.conflicted === 0 && summary.failed === 0) {
              await finish();
            } else if (summary.conflicted > 0) {
              setError("A cloud or legacy backup needs review. It has not been overwritten.");
              await loadBackup();
            } else {
              throw new Error("OWNER_FIRST_BACKUP_NOT_CONFIRMED");
            }
          } catch {
            setError("The first owner backup could not be confirmed. Local villages remain on this device.");
          } finally {
            setBusy(false);
          }
        })();
      },
    });;
  };
  const continueWithoutRestoring = async () => {
    if (!inspection || inspection.status !== "available") {
      await finish();
      return;
    }
    setBusy(true);
    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      await deferOwnerProgressionBackupRestore(inspection.backup.revision);
      assertAuthenticatedOwnerContext(ownerContext);
      await finish();
    } catch {
      setError("We couldn't save your decision. Automatic backup remains paused to protect the cloud copy.");
    } finally {
      setBusy(false);
    }
  };

  if (busy || (!inspection && !error)) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.gold} />
        <Text style={styles.subtitle}>Checking your owner backup…</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    );
  }

  if (!inspection) {
    return (
      <View style={styles.screen}>
        <Text style={styles.title}>Backup unavailable</Text>
        <Text style={styles.error}>{error ?? "We could not inspect your owner backup."}</Text>
        <Pressable style={styles.secondaryButton} onPress={() => void loadBackup()}>
          <Text style={styles.secondaryText}>Try again</Text>
        </Pressable>
        <Pressable style={styles.textButton} onPress={() => void finish()}>
          <Text style={styles.textButtonText}>Continue to Clash One</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={styles.content} style={styles.screen}>
      <View style={styles.iconWrap}>
        <Ionicons name="cloud-download-outline" size={34} color={colors.gold} />
      </View>
      <Text style={styles.eyebrow}>CLASH ONE CLOUD BACKUP</Text>
      <Text style={styles.title}>Your villages, together.</Text>
      <Text style={styles.subtitle}>
        One backup belongs to your Clash One account and contains all linked villages.
        Restore it as one owner-level snapshot.
      </Text>

      {inspection.status === "not_found" && ownerRestoreDeferred && accounts.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No owner backup found</Text>
          <Text style={styles.subtitle}>The previous restore choice paused uploads, but no owner backup is available. You can explicitly use this device as the source after the app checks for legacy cloud villages.</Text>
          <Pressable style={styles.primaryButton} onPress={useLocalAsFirstOwnerBackup}>
            <Text style={styles.primaryText}>Use this device as backup source</Text>
          </Pressable>
          <Pressable style={styles.textButton} onPress={() => void finish()}>
            <Text style={styles.textButtonText}>Continue without backup</Text>
          </Pressable>
        </View>
      ) : inspection.status === "available" ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Cloud backup</Text>
            <Text style={styles.metric}>{cloudAccounts.length} linked villages</Text>
            <Text style={styles.meta}>{cloudProgressionCount} progression records</Text>
            <Text style={styles.meta}>Revision {inspection.backup.revision} · Updated {new Date(inspection.backup.updatedAt).toLocaleString()}</Text>
            {cloudAccounts.map((account) => (
              <View key={account.playerTag} style={styles.villageRow}>
                <View style={styles.villageDot} />
                <View style={styles.villageText}>
                  <Text style={styles.villageName}>{account.accountName || "Unnamed village"}</Text>
                  <Text style={styles.meta}>{account.playerTag}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>This device</Text>
            <Text style={styles.metric}>{localAccountsPreview.length} linked villages</Text>
            <Text style={styles.meta}>{localProgressionCount} progression records · {localOnlyCount} local-only village(s)</Text>
          </View>
          <Pressable disabled={busy} style={styles.primaryButton} onPress={restoreAllVillages}>
            <Text style={styles.primaryText}>Restore all villages</Text>
          </Pressable>
          {accounts.length > 0 ? (
            <Pressable disabled={busy} style={styles.secondaryButton} onPress={() => void keepThisDevice()}>
              <Text style={styles.secondaryText}>Keep this device and replace cloud</Text>
            </Pressable>
          ) : null}
          <Pressable disabled={busy} style={styles.textButton} onPress={() => void continueWithoutRestoring()}>
            <Text style={styles.textButtonText}>Continue without restoring</Text>
          </Pressable>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Backup needs attention</Text>
          <Text style={styles.subtitle}>
            {inspection.status === "unsupported_schema"
              ? "This backup was created with an unsupported format. Update Clash One before restoring it."
              : inspection.status === "invalid_backup"
                ? "The cloud backup failed validation. It has not been applied to this device."
                : ownerSyncErrorCode === "OWNER_BACKUP_LEGACY_MIGRATION_REQUIRED"
                  ? "Older village backups were found but use a format this version cannot safely migrate. They have not been overwritten. Update Clash One or contact support."
                  : ownerRestoreDeferred
                    ? "Restore is deferred. The existing cloud copy remains protected and automatic uploads are paused."
                    : ownerSyncErrorCode === "OWNER_PROGRESSION_BACKUP_CONFLICT"
                      ? "The cloud owner backup is missing or differs from the last known revision. Local data is preserved and automatic overwrite is blocked."
                      : "No owner backup is available."}
          </Text>
          <Pressable style={styles.secondaryButton} onPress={() => void loadBackup()}>
            <Text style={styles.secondaryText}>Check again</Text>
          </Pressable>
          <Pressable style={styles.textButton} onPress={() => void finish()}>
            <Text style={styles.textButtonText}>Continue to Clash One</Text>
          </Pressable>
        </View>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ConfirmModal
        visible={confirmation !== null}
        title={confirmation?.title ?? ""}
        message={confirmation?.message ?? ""}
        confirmText={confirmation?.confirmText ?? "Confirm"}
        destructive
        onCancel={() => setConfirmation(null)}
        onConfirm={() => confirmation?.onConfirm()}
      />
    </ScrollView>
  );
}

const createStyles = (colors: ReturnType<typeof useHomeColors>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", padding: 24 },
  content: { flexGrow: 1, justifyContent: "center", padding: 24, paddingBottom: 40 },
  iconWrap: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", marginBottom: 20, alignSelf: "center" },
  eyebrow: { color: colors.gold, fontSize: 11, fontWeight: "800", letterSpacing: 1.6, textAlign: "center" },
  title: { color: colors.textPrimary, fontSize: 27, fontWeight: "900", textAlign: "center", marginTop: 10 },
  subtitle: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 10 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 18 },
  cardTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  metric: { color: colors.textPrimary, fontSize: 22, fontWeight: "900", marginTop: 8 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  villageRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 14 },
  villageDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold },
  villageText: { flex: 1 },
  villageName: { color: colors.textPrimary, fontSize: 13, fontWeight: "700" },
  primaryButton: { backgroundColor: colors.gold, padding: 16, borderRadius: 13, alignItems: "center", marginTop: 22 },
  primaryText: { color: colors.textDark, fontSize: 14, fontWeight: "900" },
  secondaryButton: { backgroundColor: colors.surfaceRaised, borderColor: colors.borderStrong, borderWidth: 1, padding: 14, borderRadius: 13, alignItems: "center", marginTop: 12 },
  secondaryText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800", textAlign: "center" },
  textButton: { padding: 14, alignItems: "center", marginTop: 6 },
  textButtonText: { color: colors.textSecondary, fontSize: 13, fontWeight: "700" },
  error: { color: colors.danger, fontSize: 13, textAlign: "center", marginTop: 16 },
});
