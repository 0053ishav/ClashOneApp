import type { PlayerTag } from "@/types/identity";
import type { CloudProgressionInspection } from "@/services/sync/progressionSnapshotReadService";
import { decideProgressionRestore } from "@/services/sync/progressionRestoreDecision";

const playerTag = "#ABC123" as PlayerTag;
const state = {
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

const cloud = {
  revision: 4,
  stateSchemaVersion: 1,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  clientUpdatedAt: "2026-12-02T09:59:00.000Z",
};

function available(
  localPresence: "account_missing" | "empty" | "non_empty",
): Extract<CloudProgressionInspection, { status: "available" }> {
  return {
    status: "available",
    playerTag,
    localPresence,
    cloud,
    state,
  };
}

describe("progressionRestoreDecision", () => {
  it("does not offer restore when no cloud snapshot exists", () => {
    const result = decideProgressionRestore({
      status: "not_found",
      playerTag,
      localPresence: "empty",
    });

    expect(result).toEqual({
      status: "unavailable",
      reason: "cloud_snapshot_missing",
    });
  });

  it("blocks an unsupported schema without exposing a candidate payload", () => {
    const result = decideProgressionRestore({
      status: "unsupported_schema",
      playerTag,
      localPresence: "empty",
      cloud: { ...cloud, stateSchemaVersion: 2 },
      direction: "newer",
    });

    expect(result).toEqual({
      status: "blocked",
      reason: "unsupported_cloud_schema",
      cloudSchemaVersion: 2,
      direction: "newer",
    });
    expect(result).not.toHaveProperty("candidate");
  });

  it("blocks an invalid snapshot", () => {
    const result = decideProgressionRestore({
      status: "invalid_snapshot",
      playerTag,
      localPresence: "empty",
      cloud,
      reason: "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    });

    expect(result).toEqual({
      status: "blocked",
      reason: "invalid_cloud_snapshot",
      validationError: "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    });
  });

  it("requires local account metadata before restoring to a missing account", () => {
    const result = decideProgressionRestore(available("account_missing"));

    expect(result).toMatchObject({
      status: "account_setup_required",
      reason: "local_account_missing",
      requiredBeforeRestore: "create_local_account_metadata",
      candidate: { cloudRevision: 4 },
    });
  });

  it("requires explicit confirmation to restore into an empty local account", () => {
    const result = decideProgressionRestore(available("empty"));

    expect(result).toMatchObject({
      status: "confirmation_required",
      reason: "local_progression_empty",
      confirmation: "restore_into_empty_local_account",
      candidate: { cloudRevision: 4, state },
    });
  });

  it("requires explicit overwrite confirmation when local progression exists", () => {
    const result = decideProgressionRestore(available("non_empty"));

    expect(result).toMatchObject({
      status: "confirmation_required",
      reason: "local_progression_non_empty",
      confirmation: "replace_existing_local_progression",
      mergeAvailable: false,
      candidate: { cloudRevision: 4, state },
    });
  });
});
