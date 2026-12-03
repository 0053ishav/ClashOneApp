import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  captureAuthenticatedOwnerContext,
  assertAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { getProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";
import { inspectCloudProgressionSnapshot } from "@/services/sync/progressionSnapshotReadService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));

jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

jest.mock("@/services/supabase/progressionSnapshotRepository", () => ({
  getProgressionSnapshot: jest.fn(),
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;
const db = { getFirstAsync: jest.fn() };

const validState = {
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

const cloudSnapshot = {
  player_tag: playerTag,
  revision: 3,
  state_schema_version: 1,
  state: validState,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: "2026-12-02T10:00:00.000Z",
  client_updated_at: "2026-12-02T09:59:00.000Z",
};

describe("progressionSnapshotReadService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db,
    });
    db.getFirstAsync
      .mockResolvedValueOnce({ player_tag: playerTag })
      .mockResolvedValueOnce({ has_progression: 0 });
    (getProgressionSnapshot as jest.Mock).mockResolvedValue(cloudSnapshot);
  });

  it("returns a validated cloud snapshot and identifies an empty local account", async () => {
    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toEqual({
      status: "available",
      playerTag,
      localPresence: "empty",
      cloud: {
        revision: 3,
        stateSchemaVersion: 1,
        createdAt: cloudSnapshot.created_at,
        updatedAt: cloudSnapshot.updated_at,
        clientUpdatedAt: cloudSnapshot.client_updated_at,
      },
      state: validState,
    });
    expect(getProgressionSnapshot).toHaveBeenCalledWith(client, playerTag);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("does not infer an empty account when the local account is missing", async () => {
    db.getFirstAsync.mockReset().mockResolvedValueOnce(null);

    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toMatchObject({
      status: "available",
      localPresence: "account_missing",
    });
    expect(db.getFirstAsync).toHaveBeenCalledTimes(1);
  });

  it("identifies non-empty local progression without reading or changing it", async () => {
    db.getFirstAsync
      .mockReset()
      .mockResolvedValueOnce({ player_tag: playerTag })
      .mockResolvedValueOnce({ has_progression: 1 });

    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toMatchObject({
      status: "available",
      localPresence: "non_empty",
    });
    expect(db.getFirstAsync).toHaveBeenCalledTimes(2);
  });

  it("returns not_found when the cloud has no snapshot", async () => {
    (getProgressionSnapshot as jest.Mock).mockResolvedValue(null);

    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toEqual({
      status: "not_found",
      playerTag,
      localPresence: "empty",
    });
  });

  it("does not parse a future schema as v1", async () => {
    (getProgressionSnapshot as jest.Mock).mockResolvedValue({
      ...cloudSnapshot,
      state_schema_version: 2,
      state: { format: "future.payload" },
    });

    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toMatchObject({
      status: "unsupported_schema",
      direction: "newer",
      cloud: { stateSchemaVersion: 2 },
    });
  });

  it("rejects a malformed v1 payload without exposing it as restorable state", async () => {
    (getProgressionSnapshot as jest.Mock).mockResolvedValue({
      ...cloudSnapshot,
      state: { ...validState, upgrades: undefined },
    });

    const result = await inspectCloudProgressionSnapshot({ client, playerTag });

    expect(result).toMatchObject({
      status: "invalid_snapshot",
      reason: "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    });
    expect(result).not.toHaveProperty("state");
  });
});
