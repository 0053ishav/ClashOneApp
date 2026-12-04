import { getAccounts } from "@/services/accountService";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { toPlayerTag } from "@/types/identity";
import {
  OWNER_PROGRESSION_BACKUP_FORMAT,
  OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
  type OwnerProgressionBackupAccountV1,
  type OwnerProgressionBackupStateV1,
} from "./ownerProgressionBackupContract";
import { exportLocalProgressionSnapshot } from "./progressionSnapshotExporter";
import { assertProgressionSnapshotStateV1 } from "./progressionSnapshotValidation";

export interface ExportedOwnerProgressionBackup {
  readonly state: OwnerProgressionBackupStateV1;
  readonly stateSchemaVersion: typeof OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION;
  readonly clientUpdatedAt: string;
}

/**
 * Captures every locally linked village for the current Clerk owner.
 * Each village uses the canonical progression exporter and validator; account
 * metadata is captured separately and never treated as a player-tag identity.
 */
export async function exportLocalOwnerProgressionBackup(): Promise<ExportedOwnerProgressionBackup> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const accounts = await getAccounts();
  assertAuthenticatedOwnerContext(ownerContext);

  const villages: OwnerProgressionBackupAccountV1[] = [];
  for (const account of accounts) {
    assertAuthenticatedOwnerContext(ownerContext);
    const playerTag = toPlayerTag(account.tag);
    const snapshot = await exportLocalProgressionSnapshot(playerTag);
    assertAuthenticatedOwnerContext(ownerContext);
    assertProgressionSnapshotStateV1(snapshot.state);
    villages.push({
      playerTag,
      accountName: account.name,
      displayColor: account.color,
      townHallLevel: Number.isSafeInteger(account.townhall) ? account.townhall : null,
      builderCount: Number.isSafeInteger(account.builderCount) ? account.builderCount : 1,
      builderBaseBuilderCount: Number.isSafeInteger(account.builderBaseBuilderCount)
        ? account.builderBaseBuilderCount
        : 1,
      progression: snapshot.state,
    });
  }

  assertAuthenticatedOwnerContext(ownerContext);
  return {
    state: {
      format: OWNER_PROGRESSION_BACKUP_FORMAT,
      accounts: villages,
    },
    stateSchemaVersion: OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION,
    clientUpdatedAt: new Date().toISOString(),
  };
}
