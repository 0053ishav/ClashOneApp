import { assertProgressionSnapshotStateV1 } from "@/services/sync/progressionSnapshotValidation";

const validSnapshot = {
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

describe("progressionSnapshotValidation", () => {
  it("accepts a complete v1 snapshot with empty collections and null singletons", () => {
    expect(() =>
      assertProgressionSnapshotStateV1(validSnapshot),
    ).not.toThrow();
  });

  it("rejects a missing collection instead of treating it as unknown", () => {
    const incomplete = { ...validSnapshot, upgrades: undefined };

    expect(() => assertProgressionSnapshotStateV1(incomplete)).toThrow(
      "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    );
  });

  it("rejects an unsupported payload format", () => {
    expect(() =>
      assertProgressionSnapshotStateV1({
        ...validSnapshot,
        format: "future.format",
      }),
    ).toThrow("UNSUPPORTED_PROGRESSION_SNAPSHOT_FORMAT");
  });

  it("rejects non-JSON values inside a collection", () => {
    expect(() =>
      assertProgressionSnapshotStateV1({
        ...validSnapshot,
        upgrades: [{ finishAt: Number.POSITIVE_INFINITY }],
      }),
    ).toThrow("INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades");
  });

  it("rejects a non-object singleton", () => {
    expect(() =>
      assertProgressionSnapshotStateV1({
        ...validSnapshot,
        importedBoosts: "unexpected",
      }),
    ).toThrow("INVALID_PROGRESSION_SNAPSHOT_SINGLETON:importedBoosts");
  });

  it("rejects a non-object root", () => {
    expect(() => assertProgressionSnapshotStateV1(null)).toThrow(
      "INVALID_PROGRESSION_SNAPSHOT_ROOT",
    );
  });
});
