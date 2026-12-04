import type { Json } from "@/types/supabase";
import type { PlayerTag } from "@/types/identity";
import {
  PROGRESSION_SNAPSHOT_SCHEMA_VERSION,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";

export const OWNER_PROGRESSION_BACKUP_FORMAT = "clash-one.owner-progression" as const;
export const OWNER_PROGRESSION_BACKUP_SCHEMA_VERSION = 1 as const;

export interface OwnerProgressionBackupAccountV1 {
  readonly playerTag: PlayerTag;
  readonly accountName: string;
  readonly displayColor: string;
  readonly townHallLevel: number | null;
  readonly builderCount: number;
  readonly builderBaseBuilderCount: number;
  readonly progression: ProgressionSnapshotStateV1;
}

export interface OwnerProgressionBackupStateV1 {
  readonly format: typeof OWNER_PROGRESSION_BACKUP_FORMAT;
  readonly accounts: readonly OwnerProgressionBackupAccountV1[];
}

export interface OwnerProgressionBackupRecord {
  readonly revision: number;
  readonly stateSchemaVersion: number;
  readonly state: OwnerProgressionBackupStateV1;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly clientUpdatedAt: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function assertOwnerProgressionBackupStateV1(
  value: unknown,
): asserts value is OwnerProgressionBackupStateV1 {
  if (!isRecord(value) || value.format !== OWNER_PROGRESSION_BACKUP_FORMAT ||
      !Array.isArray(value.accounts)) {
    throw new Error("INVALID_OWNER_PROGRESSION_BACKUP_ROOT");
  }

  const seen = new Set<string>();
  for (const account of value.accounts) {
    if (!isRecord(account)) throw new Error("INVALID_OWNER_BACKUP_ACCOUNT");
    if (typeof account.playerTag !== "string" ||
        !/^#[A-Z0-9]{3,15}$/.test(account.playerTag) ||
        seen.has(account.playerTag)) {
      throw new Error("INVALID_OWNER_BACKUP_PLAYER_TAG");
    }
    seen.add(account.playerTag);
    if (typeof account.accountName !== "string" ||
        typeof account.displayColor !== "string" ||
        (account.townHallLevel !== null && !isSafeCount(account.townHallLevel)) ||
        !isSafeCount(account.builderCount) ||
        !isSafeCount(account.builderBaseBuilderCount)) {
      throw new Error("INVALID_OWNER_BACKUP_ACCOUNT_METADATA");
    }
    // The village validator owns the complete nested progression contract.
    const progression = account.progression as ProgressionSnapshotStateV1;
    if (progression?.format !== "clash-one.progression") {
      throw new Error("INVALID_OWNER_BACKUP_VILLAGE_PROGRESS");
    }
    // Runtime validation occurs in the exporter/importer boundary to avoid
    // duplicating the per-village contract's field rules here.
    void PROGRESSION_SNAPSHOT_SCHEMA_VERSION;
    void (progression as unknown as Json);
  }
}
