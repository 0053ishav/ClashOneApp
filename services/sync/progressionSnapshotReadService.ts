import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { getProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import type { PlayerTag } from "@/types/identity";
import {
  PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";
import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

type LocalProgressionPresence = "account_missing" | "empty" | "non_empty";

interface LocalAccountRow {
  player_tag: string;
}

interface LocalProgressionPresenceRow {
  has_progression: number;
}

export interface CloudSnapshotMetadata {
  readonly revision: number;
  readonly stateSchemaVersion: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly clientUpdatedAt: string | null;
}

interface InspectionBase {
  readonly playerTag: PlayerTag;
  readonly localPresence: LocalProgressionPresence;
}

export type CloudProgressionInspection =
  | (InspectionBase & {
      readonly status: "not_found";
    })
  | (InspectionBase & {
      readonly status: "unsupported_schema";
      readonly cloud: CloudSnapshotMetadata;
      readonly direction: "older" | "newer";
    })
  | (InspectionBase & {
      readonly status: "invalid_snapshot";
      readonly cloud: CloudSnapshotMetadata;
      readonly reason: string;
    })
  | (InspectionBase & {
      readonly status: "available";
      readonly cloud: CloudSnapshotMetadata;
      readonly state: ProgressionSnapshotStateV1;
    });

const LOCAL_ACCOUNT_SQL = `
  SELECT player_tag
  FROM accounts
  WHERE owner_user_id = ? AND player_tag = ?
  LIMIT 1
`;

/**
 * Checks every table in the v1 progression aggregate. A local account with no
 * rows in these tables is safe to classify as empty; preferences outside the
 * progression aggregate are intentionally not part of this decision.
 */
const LOCAL_PROGRESSION_EXISTS_SQL = `
  SELECT CASE WHEN
    EXISTS (SELECT 1 FROM structure_instances WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM planner_plans WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM planner_plan_items WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM upgrades WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM entities WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM building_progress WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM magic_item_inventory WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM magic_item_usage_events WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM imported_boosts WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM gold_pass_settings WHERE owner_user_id = ? AND account_player_tag = ?)
    OR EXISTS (SELECT 1 FROM re_engagement_boost_settings WHERE owner_user_id = ? AND account_player_tag = ?)
  THEN 1 ELSE 0 END AS has_progression
`;

function toCloudMetadata(snapshot: NonNullable<Awaited<ReturnType<typeof getProgressionSnapshot>>>): CloudSnapshotMetadata {
  return {
    revision: snapshot.revision,
    stateSchemaVersion: snapshot.state_schema_version,
    createdAt: snapshot.created_at,
    updatedAt: snapshot.updated_at,
    clientUpdatedAt: snapshot.client_updated_at,
  };
}

async function readLocalProgressionPresence(
  playerTag: PlayerTag,
  ownerUserId: string,
): Promise<LocalProgressionPresence> {
  const { ownerContext, db } = await openAuthenticatedOwnerDatabase();

  const account = await db.getFirstAsync<LocalAccountRow>(LOCAL_ACCOUNT_SQL, [
    ownerUserId,
    playerTag,
  ]);
  if (!account) {
    assertAuthenticatedOwnerContext(ownerContext);
    return "account_missing";
  }

  const parameters = Array.from({ length: 12 }, () => [ownerUserId, playerTag]).flat();
  const row = await db.getFirstAsync<LocalProgressionPresenceRow>(
    LOCAL_PROGRESSION_EXISTS_SQL,
    parameters,
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return row?.has_progression === 1 ? "non_empty" : "empty";
}

/**
 * Read-only cloud inspection. It never mutates local SQLite and never restores
 * data. The caller must obtain explicit user consent before any future restore.
 */
export async function inspectCloudProgressionSnapshot(input: {
  readonly client: ClashOneSupabaseClient;
  readonly playerTag: PlayerTag;
}): Promise<CloudProgressionInspection> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const { ownerUserId } = ownerContext;

  const localPresence = await readLocalProgressionPresence(
    input.playerTag,
    ownerUserId,
  );
  assertAuthenticatedOwnerContext(ownerContext);

  const snapshot = await getProgressionSnapshot(input.client, input.playerTag);
  assertAuthenticatedOwnerContext(ownerContext);

  if (!snapshot) {
    return {
      status: "not_found",
      playerTag: input.playerTag,
      localPresence,
    };
  }

  const cloud = toCloudMetadata(snapshot);
  if (snapshot.state_schema_version !== PROGRESSION_SNAPSHOT_SCHEMA_VERSION) {
    return {
      status: "unsupported_schema",
      playerTag: input.playerTag,
      localPresence,
      cloud,
      direction:
        snapshot.state_schema_version > PROGRESSION_SNAPSHOT_SCHEMA_VERSION
          ? "newer"
          : "older",
    };
  }

  try {
    assertProgressionSnapshotStateV1(snapshot.state);
  } catch (error) {
    return {
      status: "invalid_snapshot",
      playerTag: input.playerTag,
      localPresence,
      cloud,
      reason: error instanceof Error ? error.message : "INVALID_SNAPSHOT",
    };
  }

  return {
    status: "available",
    playerTag: input.playerTag,
    localPresence,
    cloud,
    state: snapshot.state,
  };
}
