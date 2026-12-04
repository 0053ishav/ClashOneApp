import { getAccounts } from "@/services/accountService";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { getOwnerProgressionBackup } from "@/services/supabase/ownerProgressionBackupRepository";
import {
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  assertOwnerProgressionBackupStateV1,
  type OwnerProgressionBackupRecord,
} from "./ownerProgressionBackupContract";

export type OwnerProgressionBackupInspection =
  | {
      readonly status: "not_found";
      readonly localVillageCount: number;
      readonly localPlayerTags: readonly string[];
    }
  | {
      readonly status: "unsupported_schema";
      readonly backup: Omit<OwnerProgressionBackupRecord, "state">;
      readonly direction: "older" | "newer";
      readonly localVillageCount: number;
    }
  | {
      readonly status: "invalid_backup";
      readonly revision: number;
      readonly reason: string;
      readonly localVillageCount: number;
    }
  | {
      readonly status: "available";
      readonly backup: OwnerProgressionBackupRecord;
      readonly localVillageCount: number;
      readonly localPlayerTags: readonly string[];
    };

export async function inspectOwnerProgressionBackup(
  client: ClashOneSupabaseClient,
): Promise<OwnerProgressionBackupInspection> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const [localAccounts, cloud] = await Promise.all([
    getAccounts(),
    getOwnerProgressionBackup(client),
  ]);
  assertAuthenticatedOwnerContext(ownerContext);

  if (!cloud) {
    return {
      status: "not_found",
      localVillageCount: localAccounts.length,
      localPlayerTags: localAccounts.map((account) => account.tag),
    };
  }

  const metadata = {
    revision: cloud.revision,
    stateSchemaVersion: cloud.state_schema_version,
    createdAt: cloud.created_at,
    updatedAt: cloud.updated_at,
    clientUpdatedAt: cloud.client_updated_at,
  };
  if (cloud.state_schema_version !== OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION) {
    return {
      status: "unsupported_schema",
      backup: metadata,
      direction: cloud.state_schema_version > OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION
        ? "newer"
        : "older",
      localVillageCount: localAccounts.length,
    };
  }

  try {
    assertOwnerProgressionBackupStateV1(cloud.state);
    return {
      status: "available",
      backup: { ...metadata, state: cloud.state },
      localVillageCount: localAccounts.length,
      localPlayerTags: localAccounts.map((account) => account.tag),
    };
  } catch (error) {
    return {
      status: "invalid_backup",
      revision: cloud.revision,
      reason: error instanceof Error ? error.message : "INVALID_OWNER_BACKUP",
      localVillageCount: localAccounts.length,
    };
  }
}
