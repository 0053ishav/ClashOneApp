import type { PlayerTag } from "@/types/identity";
import {
  OWNER_PROGRESSION_BACKUP_FORMAT,
  assertOwnerProgressionBackupStateV1,
  type OwnerProgressionBackupStateV1,
} from "@/services/sync/ownerProgressionBackupContract";

const progression = {
  format: "clash-one.progression" as const,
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

function state(): OwnerProgressionBackupStateV1 {
  return {
    format: OWNER_PROGRESSION_BACKUP_FORMAT,
    accounts: [{
      playerTag: "#ABC123" as PlayerTag,
      accountName: "Main",
      displayColor: "#ffffff",
      townHallLevel: 18,
      builderCount: 6,
      builderBaseBuilderCount: 2,
      progression,
    }],
  };
}

describe("ownerProgressionBackupContract", () => {
  it("accepts an owner envelope containing validated village progression", () => {
    expect(() => assertOwnerProgressionBackupStateV1(state())).not.toThrow();
  });

  it("rejects duplicate player tags inside one owner backup", () => {
    const candidate = state();
    const duplicated = {
      ...candidate,
      accounts: [...candidate.accounts, candidate.accounts[0]!],
    };
    expect(() => assertOwnerProgressionBackupStateV1(duplicated)).toThrow(
      "INVALID_OWNER_BACKUP_PLAYER_TAG",
    );
  });

  it("rejects malformed nested village progression", () => {
    const candidate = state();
    const invalid = {
      ...candidate,
      accounts: [{
        ...candidate.accounts[0],
        progression: { ...progression, upgrades: undefined },
      }],
    };
    expect(() => assertOwnerProgressionBackupStateV1(invalid)).toThrow(
      "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    );
  });

  it("rejects unsafe account metadata before restore", () => {
    const candidate = state();
    const invalid = {
      ...candidate,
      accounts: [{
        ...candidate.accounts[0],
        builderCount: -1,
      }],
    };
    expect(() => assertOwnerProgressionBackupStateV1(invalid)).toThrow(
      "INVALID_OWNER_BACKUP_ACCOUNT_METADATA",
    );
  });
});
