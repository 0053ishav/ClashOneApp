"use no memo";

import { ConfirmModal } from "@/components/ConfirmModal";
import { JsonImportScreenLayout } from "@/components/JsonImportScreenLayout";
import { type ClipboardPasteError } from "@/components/JsonClipboardInput";
import { importVillageJson } from "@/services/jsonImport/jsonImportService";
import { useOptionalSupabaseClient } from "@/provider/supabaseProvider";
import { inspectCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotReadService";
import { decideProgressionRestore, type ProgressionRestoreDecision } from "@/services/sync/progressionRestoreDecision";
import { restoreCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotRestoreService";
import { deferProgressionRestore, getLocalProgressionSyncRecord } from "@/services/sync/progressionSyncStateService";
import { toPlayerTag } from "@/types/identity";
import { getSessionSource, track } from "@/utils/analytics/analytics";
import { assertAuthenticatedOwnerContext, captureAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { emitWidgetUpdate } from "@/utils/widget/widgetEvents";
import { useRouter } from "expo-router";
import { useState } from "react";

export default function AddAccountScreen() {
  const router = useRouter();
  const supabaseClient = useOptionalSupabaseClient();
  const [isImporting, setIsImporting] = useState(false);
  const [tag, setTag] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [modalTitle, setModalTitle] = useState("");
  const [modalMessage, setModalMessage] = useState("");
  const [shouldNavigate, setShouldNavigate] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{ decision: Extract<ProgressionRestoreDecision, { status: "confirmation_required" }>; ownerUserId: string } | null>(null);

  const refreshWidget = async () => {
    emitWidgetUpdate();
  };

  const handlePasteError = (error: ClipboardPasteError) => {
    setModalTitle(error === "empty" ? "Clipboard Empty" : "Clipboard Unavailable");
    setModalMessage(
      error === "empty"
        ? "No village data found. Copy the village export from the game first."
        : "Could not read the clipboard. Copy the village export again and retry.",
    );
    setModalVisible(true);
  };

  const handleOpenGameError = () => {
    setModalTitle("Unable to open Clash of Clans");
    setModalMessage("Please open the game manually and go to Settings → More Settings.");
    setModalVisible(true);
  };

  const presentCloudRestoreIfAvailable = async (playerTagValue: string): Promise<boolean> => {
    const playerTag = toPlayerTag(playerTagValue);
    if (!supabaseClient) return false;

    try {
      const ownerContext = captureAuthenticatedOwnerContext();
      // The automatic coordinator may have completed a create-only first
      // backup while the import flow was finishing. Do not mistake that
      // just-created snapshot for a pre-existing backup to restore.
      const localSyncRecord = await getLocalProgressionSyncRecord(playerTag);
      assertAuthenticatedOwnerContext(ownerContext);
      if (
        localSyncRecord &&
        localSyncRecord.cloudRevision !== null &&
        localSyncRecord.generation === localSyncRecord.syncedGeneration
      ) {
        return false;
      }

      const inspection = await inspectCloudProgressionSnapshot({
        client: supabaseClient,
        playerTag,
      });
      assertAuthenticatedOwnerContext(ownerContext);
      const decision = decideProgressionRestore(inspection);
      if (decision.status !== "confirmation_required") return false;

      setPendingRestore({ decision, ownerUserId: ownerContext.ownerUserId });
      setModalTitle("Cloud backup found");
      setModalMessage(
        decision.reason === "local_progression_empty"
          ? `A cloud backup for this village is available (revision ${decision.candidate.cloudRevision}). Restore it to this device?`
          : `A cloud backup for this village is available (revision ${decision.candidate.cloudRevision}). Restoring it will replace the progression you just imported on this device. Your cloud backup will remain unchanged.`,
      );
      setModalVisible(true);
      return true;
    } catch {
      // Cloud discovery is optional: an unavailable network must not block
      // importing or tracking the local village. Automatic backup retries later.
      return false;
    }
  };

  const handleImport = async () => {
    if (isImporting) return;
    try {
      setIsImporting(true);
      track("account_add_started", { source: getSessionSource(), trigger: "add-account" });
      if (!jsonText.trim()) {
        setModalTitle("JSON Missing");
        setModalMessage("Paste your copied village JSON into the preview before importing.");
        setModalVisible(true);
        return;
      }

      const result = await importVillageJson(jsonText);
      if (result.status === "NO_ACTIVE_BUILDERS") {
        await refreshWidget();
        setShouldNavigate(true);
        setTag(result.tag);
        if (await presentCloudRestoreIfAvailable(result.tag)) return;
        setModalTitle("Village Synced");
        setModalMessage("No active builders found. All builders are currently free.");
        setModalVisible(true);
        return;
      }

      if (result.status === "SUCCESS") {
        await refreshWidget();
        setShouldNavigate(true);
        setTag(result.tag);
        if (await presentCloudRestoreIfAvailable(result.tag)) return;
        setModalTitle(result.skippedExpired > 0 ? "Village Synced (Partial)" : "Village Synced");
        setModalMessage(
          result.skippedExpired > 0
            ? `${result.activeCount} upgrades synced.\n${result.skippedExpired} expired upgrades were ignored.`
            : `${result.activeCount} upgrades synced.`,
        );
        setModalVisible(true);
        return;
      }
      track("account_added", { source: getSessionSource(), trigger: "add-account" });
    } catch (error: unknown) {
      setShouldNavigate(false);
      track("account_add_failed", {
        error: error instanceof Error ? error.message : String(error),
        trigger: "add-account",
      });
      const errorMessage = error instanceof Error ? error.message : "";
      if (errorMessage === "INVALID_JSON") {
        setModalTitle("Invalid Format");
        setModalMessage("The pasted content is not valid JSON. Copy the correct village export and paste it again.");
      } else if (errorMessage === "INVALID_STRUCTURE") {
        setModalTitle("Invalid Village Data");
        setModalMessage("This does not appear to be valid Clash of Clans export data.");
      } else {
        setModalTitle("Import Failed");
        setModalMessage("Something went wrong while syncing your village.");
      }
      setModalVisible(true);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <>
      <JsonImportScreenLayout
        headerEyebrow="ACCOUNT SETUP"
        headerTitle="Add your village"
        headerIcon="sync-outline"
        introTitle="Your upgrades, in sync."
        introDescription="Import your Clash of Clans village export to start tracking builder, laboratory, and pet upgrades."
        exportTitle="1. Export village data"
        exportSubtitle="It only takes a moment"
        exportSteps={[
          "Open Clash of Clans settings",
          "Choose More Settings → Data Export",
          "Tap Copy, then return here",
        ]}
        pasteTitle="2. Add your JSON"
        pasteSubtitle="Paste the copied export below"
        actionLabel="Sync village"
        jsonText={jsonText}
        onJsonTextChange={setJsonText}
        onPasteError={handlePasteError}
        onOpenGameError={handleOpenGameError}
        isImporting={isImporting}
        onSync={handleImport}
        onBack={() => router.back()}
        showDisclaimer
      />
      <ConfirmModal
        visible={modalVisible}
        title={modalTitle}
        message={modalMessage}
        confirmText={pendingRestore ? "Restore backup" : "OK"}
        cancelText={pendingRestore ? "Continue without restoring" : ""}
        onCancel={async () => {
          const restore = pendingRestore;
          setModalVisible(false);
          if (restore) {
            try {
              const ownerContext = captureAuthenticatedOwnerContext();
              if (ownerContext.ownerUserId !== restore.ownerUserId) {
                throw new Error("AUTHENTICATED_OWNER_CHANGED");
              }
              const record = await getLocalProgressionSyncRecord(
                restore.decision.candidate.playerTag,
              );
              assertAuthenticatedOwnerContext(ownerContext);
              const deferred = await deferProgressionRestore({
                playerTag: restore.decision.candidate.playerTag,
                generation: record?.generation ?? null,
                expectedCloudRevision: restore.decision.candidate.cloudRevision,
              });
              assertAuthenticatedOwnerContext(ownerContext);
              if (!deferred) throw new Error("RESTORE_DECISION_STATE_CHANGED");
            } catch {
              setModalTitle("Restore choice couldn't be saved");
              setModalMessage(
                "You can continue with this device. The existing cloud backup remains protected, but automatic backup will stay paused until you review it in Settings.",
              );
              setModalVisible(true);
              setPendingRestore(null);
              return;
            }
          }
          setPendingRestore(null);
          if (shouldNavigate) router.replace(`/value?tag=${encodeURIComponent(tag)}`);
        }}
        onConfirm={async () => {
          setModalVisible(false);
          const restore = pendingRestore;
          setPendingRestore(null);
          if (restore && !supabaseClient) {
            setModalTitle("Restore unavailable");
            setModalMessage(
              "The cloud connection is no longer available. Your local progression is unchanged. Continue without restoring and review the backup later in Settings.",
            );
            setModalVisible(true);
            return;
          }
          if (restore && supabaseClient) {
            try {
              const ownerContext = captureAuthenticatedOwnerContext();
              if (ownerContext.ownerUserId !== restore.ownerUserId) {
                throw new Error("AUTHENTICATED_OWNER_CHANGED");
              }
              await restoreCloudProgressionSnapshot({
                client: supabaseClient,
                playerTag: restore.decision.candidate.playerTag,
                expectedCloudRevision: restore.decision.candidate.cloudRevision,
                confirmation: restore.decision.confirmation,
                state: restore.decision.candidate.state,
              });
              router.replace(`/value?tag=${encodeURIComponent(tag)}`);
            } catch {
              setModalTitle("Restore couldn't be completed");
              setModalMessage(
                "Your local progression was not replaced. The cloud backup may have changed or become unavailable. You can continue with this device and review the backup again later.",
              );
              setShouldNavigate(true);
              setModalVisible(true);
            }
            return;
          }
          if (shouldNavigate) router.replace(`/value?tag=${encodeURIComponent(tag)}`);
        }}
      />
    </>
  );
}
