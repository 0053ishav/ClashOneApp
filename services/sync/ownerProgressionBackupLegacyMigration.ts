import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { listPlayerAccounts } from "@/services/supabase/playerAccountRepository";
import {
  getOwnerProgressionBackup,
  OwnerProgressionBackupConflictError,
  saveOwnerProgressionBackup,
} from "@/services/supabase/ownerProgressionBackupRepository";
import {
  getProgressionSnapshot as getLegacyProgressionSnapshot,
} from "@/services/supabase/progressionSnapshotRepository";
import { toPlayerTag } from "@/types/identity";
import {
  OWNER_PROGRESSION_BACKUP_FORMAT,
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  type OwnerProgressionBackupStateV1,
} from "./ownerProgressionBackupContract";
import {
  PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";
import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

/**
 * One-time, non-destructive format migration. It copies the existing cloud
 * per-village snapshots into the owner envelope; it never mutates/deletes the
 * legacy rows. Local-device data is intentionally not mixed into this copy.
 */
export async function migrateLegacyCloudSnapshotsToOwnerBackup(
  client: ClashOneSupabaseClient,
) {
  const existingAccounts = await listPlayerAccounts(client);
  if (existingAccounts.length === 0) return null;

  const accounts: OwnerProgressionBackupStateV1["accounts"][number][] = [];
  for (const account of existingAccounts) {
    const playerTag = toPlayerTag(account.player_tag);
    const legacy = await getLegacyProgressionSnapshot(client, playerTag);
    let progression: ProgressionSnapshotStateV1;

    if (!legacy) {
      progression = {
        format: "clash-one.progression",
        structureInstances: [],
        plannerPlans: [],
        plannerPlanItems: [],
        upgrades: [],
        entities: [],
        buildingProgress: [],
        magicItemInventory: [],
        activeMagicEffects: [],
        magicItemUsageEvents: [],
        importedBoosts: null,
        goldPassSettings: null,
        reEngagementBoostSettings: null,
      };
    } else {
      if (legacy.state_schema_version !== PROGRESSION_SNAPSHOT_SCHEMA_VERSION) {
        throw new Error("LEGACY_PROGRESS_BACKUP_SCHEMA_UNSUPPORTED:" + playerTag);
      }
      try {
        assertProgressionSnapshotStateV1(legacy.state);
      } catch {
        throw new Error("LEGACY_PROGRESS_BACKUP_INVALID:" + playerTag);
      }
      progression = legacy.state;
    }

    accounts.push({
      playerTag,
      accountName: account.account_name,
      displayColor: account.display_color,
      townHallLevel: null,
      builderCount: 1,
      builderBaseBuilderCount: 1,
      progression,
    });
  }

  const state: OwnerProgressionBackupStateV1 = {
    format: OWNER_PROGRESSION_BACKUP_FORMAT,
    accounts,
  };

  try {
    return await saveOwnerProgressionBackup(client, {
      state,
      stateSchemaVersion: OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
      expectedRevision: null,
      clientUpdatedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof OwnerProgressionBackupConflictError) {
      return await getOwnerProgressionBackup(client);
    }
    throw error;
  }
}
