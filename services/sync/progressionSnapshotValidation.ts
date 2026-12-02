import {
  PROGRESSION_SNAPSHOT_FORMAT,
  type ProgressionSnapshotStateV1,
} from "./progressionSyncContract";

const COLLECTION_FIELDS = [
  "structureInstances",
  "plannerPlans",
  "plannerPlanItems",
  "upgrades",
  "entities",
  "buildingProgress",
  "magicItemInventory",
  "activeMagicEffects",
  "magicItemUsageEvents",
] as const;

const OPTIONAL_OBJECT_FIELDS = [
  "importedBoosts",
  "goldPassSettings",
  "reEngagementBoostSettings",
] as const;

function isJsonValue(value: unknown): value is import("@/types/supabase").Json {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }

  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }

  if (typeof value === "object") {
    return Object.values(value).every(isJsonValue);
  }

  return false;
}

/**
 * Runtime guard at the serialization boundary. TypeScript types protect
 * application callers; this guard also rejects malformed values at runtime.
 */
export function assertProgressionSnapshotStateV1(
  value: unknown,
): asserts value is ProgressionSnapshotStateV1 {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("INVALID_PROGRESSION_SNAPSHOT_ROOT");
  }

  const candidate = value as Record<string, unknown>;

  if (candidate.format !== PROGRESSION_SNAPSHOT_FORMAT) {
    throw new Error("UNSUPPORTED_PROGRESSION_SNAPSHOT_FORMAT");
  }

  for (const field of COLLECTION_FIELDS) {
    const collection = candidate[field];
    if (!Array.isArray(collection) || !collection.every(isJsonValue)) {
      throw new Error(`INVALID_PROGRESSION_SNAPSHOT_COLLECTION:${field}`);
    }
  }

  for (const field of OPTIONAL_OBJECT_FIELDS) {
    const singleton = candidate[field];
    if (
      singleton !== null &&
      (typeof singleton !== "object" ||
        Array.isArray(singleton) ||
        !isJsonValue(singleton))
    ) {
      throw new Error(`INVALID_PROGRESSION_SNAPSHOT_SINGLETON:${field}`);
    }
  }
}
