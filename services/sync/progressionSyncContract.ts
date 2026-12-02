import type { ClerkUserId, PlayerTag } from "@/types/identity";
import type { Json } from "@/types/supabase";

/**
 * Bump only when the serialized progression payload shape changes.
 * This value is persisted in progression_snapshots.state_schema_version.
 */
export const PROGRESSION_SNAPSHOT_SCHEMA_VERSION = 1 as const;

export const PROGRESSION_SNAPSHOT_FORMAT = "clash-one.progression" as const;

/**
 * Identity for one sync operation. This is runtime context, never serialized
 * into the snapshot JSON or accepted from a caller-controlled payload.
 *
 * ownerUserId comes from the authenticated Clerk session. playerTag identifies
 * the Clash of Clans village and is not an authorization identity.
 */
export interface ProgressionSyncScope {
  readonly ownerUserId: ClerkUserId;
  readonly playerTag: PlayerTag;
}

/**
 * Portable progression data. Every collection is required: an empty array
 * means the user has intentionally cleared that collection, not "unknown".
 *
 * The row's player_tag is the aggregate key. Account display metadata remains
 * in player_accounts; owner_user_id is supplied by Clerk JWT/RLS, not here.
 *
 * Row-level fields are deliberately Json until the export mapper is introduced
 * in the next task. That mapper will own SQLite row conversion and validation.
 */
export interface ProgressionSnapshotStateV1 {
  readonly format: typeof PROGRESSION_SNAPSHOT_FORMAT;

  /** Stable structure identity and manually tracked structure levels. */
  readonly structureInstances: readonly Json[];

  /** User-authored upgrade plans and their ordered candidate items. */
  readonly plannerPlans: readonly Json[];
  readonly plannerPlanItems: readonly Json[];

  /** Current upgrade timers and imported game inventory/progression. */
  readonly upgrades: readonly Json[];
  readonly entities: readonly Json[];
  readonly buildingProgress: readonly Json[];

  /** Magic-item state and usage history. */
  readonly magicItemInventory: readonly Json[];
  readonly activeMagicEffects: readonly Json[];
  readonly magicItemUsageEvents: readonly Json[];

  /** Per-account boost configuration and imported boost snapshot. */
  readonly importedBoosts: Json | null;
  readonly goldPassSettings: Json | null;
  readonly reEngagementBoostSettings: Json | null;
}

/**
 * Database metadata is authoritative for revision and server timestamps.
 * stateSchemaVersion mirrors PROGRESSION_SNAPSHOT_SCHEMA_VERSION.
 */
export interface ProgressionSnapshotVersion {
  readonly revision: number;
  readonly stateSchemaVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Client capture time in ISO-8601 UTC; not a conflict-resolution clock. */
  readonly clientUpdatedAt: string | null;
}

/**
 * Per-account sync status is runtime coordination/UI state. It must never be
 * embedded in ProgressionSnapshotStateV1.
 */
export type ProgressionSyncState =
  | { readonly status: "idle" }
  | {
      readonly status: "pending";
      readonly localChangedAt: string;
    }
  | {
      readonly status: "syncing";
      readonly startedAt: string;
      /** null means create-only; otherwise compare-and-swap against this revision. */
      readonly expectedRevision: number | null;
    }
  | {
      readonly status: "synced";
      readonly revision: number;
      readonly syncedAt: string;
    }
  | {
      readonly status: "retryable_failure";
      readonly failedAt: string;
      readonly attempt: number;
      readonly retryAt: string | null;
      readonly errorCode: string;
    }
  | {
      readonly status: "conflict";
      readonly detectedAt: string;
      readonly expectedRevision: number | null;
      readonly currentRevision: number | null;
    };

/**
 * State transition contract:
 * idle -> pending -> syncing -> synced
 *                         -> retryable_failure -> pending
 *                         -> conflict
 *
 * A new local mutation while syncing returns the account to pending after the
 * in-flight operation settles. Conflicts require an explicit resolution path;
 * there is no last-write-wins transition.
 */
