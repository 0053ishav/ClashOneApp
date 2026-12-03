import type { CloudProgressionInspection } from "./progressionSnapshotReadService";
import type { ProgressionSnapshotStateV1 } from "./progressionSyncContract";

interface CloudCandidate {
  readonly playerTag: CloudProgressionInspection["playerTag"];
  readonly cloudRevision: number;
  readonly stateSchemaVersion: number;
  readonly cloudUpdatedAt: string;
  readonly state: ProgressionSnapshotStateV1;
}

/**
 * Pure restore-policy output. These are decisions for a future UI/action layer;
 * none of the variants performs a restore or grants implicit overwrite consent.
 */
export type ProgressionRestoreDecision =
  | {
      readonly status: "unavailable";
      readonly reason: "cloud_snapshot_missing";
    }
  | {
      readonly status: "blocked";
      readonly reason: "unsupported_cloud_schema";
      readonly cloudSchemaVersion: number;
      readonly direction: "older" | "newer";
    }
  | {
      readonly status: "blocked";
      readonly reason: "invalid_cloud_snapshot";
      readonly validationError: string;
    }
  | {
      readonly status: "account_setup_required";
      readonly reason: "local_account_missing";
      readonly candidate: CloudCandidate;
      /** Cloud player-account metadata must be fetched/confirmed separately. */
      readonly requiredBeforeRestore: "create_local_account_metadata";
    }
  | {
      readonly status: "confirmation_required";
      readonly reason: "local_progression_empty";
      readonly candidate: CloudCandidate;
      readonly confirmation: "restore_into_empty_local_account";
    }
  | {
      readonly status: "confirmation_required";
      readonly reason: "local_progression_non_empty";
      readonly candidate: CloudCandidate;
      readonly confirmation: "replace_existing_local_progression";
      /** No merge strategy is defined; local data must remain untouched until confirmed. */
      readonly mergeAvailable: false;
    };

function toCandidate(
  inspection: Extract<CloudProgressionInspection, { status: "available" }>,
): CloudCandidate {
  return {
    playerTag: inspection.playerTag,
    cloudRevision: inspection.cloud.revision,
    stateSchemaVersion: inspection.cloud.stateSchemaVersion,
    cloudUpdatedAt: inspection.cloud.updatedAt,
    state: inspection.state,
  };
}

/**
 * Classifies whether a cloud snapshot can be offered for an explicit restore.
 * It is intentionally pure: it does not access SQLite, Supabase, or the UI.
 */
export function decideProgressionRestore(
  inspection: CloudProgressionInspection,
): ProgressionRestoreDecision {
  switch (inspection.status) {
    case "not_found":
      return {
        status: "unavailable",
        reason: "cloud_snapshot_missing",
      };

    case "unsupported_schema":
      return {
        status: "blocked",
        reason: "unsupported_cloud_schema",
        cloudSchemaVersion: inspection.cloud.stateSchemaVersion,
        direction: inspection.direction,
      };

    case "invalid_snapshot":
      return {
        status: "blocked",
        reason: "invalid_cloud_snapshot",
        validationError: inspection.reason,
      };

    case "available": {
      const candidate = toCandidate(inspection);

      if (inspection.localPresence === "account_missing") {
        return {
          status: "account_setup_required",
          reason: "local_account_missing",
          candidate,
          requiredBeforeRestore: "create_local_account_metadata",
        };
      }

      if (inspection.localPresence === "empty") {
        return {
          status: "confirmation_required",
          reason: "local_progression_empty",
          candidate,
          confirmation: "restore_into_empty_local_account",
        };
      }

      return {
        status: "confirmation_required",
        reason: "local_progression_non_empty",
        candidate,
        confirmation: "replace_existing_local_progression",
        mergeAvailable: false,
      };
    }
  }
}
