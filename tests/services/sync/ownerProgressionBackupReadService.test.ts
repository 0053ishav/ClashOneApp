import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { getAccounts } from "@/services/accountService";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { getOwnerProgressionBackup } from "@/services/supabase/ownerProgressionBackupRepository";
import { inspectOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupReadService";

jest.mock("@/services/accountService", () => ({ getAccounts: jest.fn() }));
jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/supabase/ownerProgressionBackupRepository", () => ({
  getOwnerProgressionBackup: jest.fn(),
}));

const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;
const state = {
  format: "clash-one.owner-progression",
  accounts: [{
    playerTag: "#ABC123",
    accountName: "Main",
    displayColor: "#ffffff",
    townHallLevel: 18,
    builderCount: 6,
    builderBaseBuilderCount: 2,
    progression: {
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
    },
  }],
};
const cloud = {
  owner_user_id: ownerContext.ownerUserId,
  revision: 5,
  state_schema_version: 1,
  state,
  client_updated_at: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-03T00:00:00.000Z",
};

describe("ownerProgressionBackupReadService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (getAccounts as jest.Mock).mockResolvedValue([{ tag: "#LOCAL1" }]);
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(cloud);
  });

  it("returns the validated owner backup and local village context", async () => {
    const result = await inspectOwnerProgressionBackup(client);

    expect(result).toMatchObject({
      status: "available",
      localVillageCount: 1,
      localPlayerTags: ["#LOCAL1"],
      backup: {
        revision: 5,
        stateSchemaVersion: 1,
        state,
      },
    });
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("returns not_found without inventing a backup", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue(null);

    await expect(inspectOwnerProgressionBackup(client)).resolves.toEqual({
      status: "not_found",
      localVillageCount: 1,
      localPlayerTags: ["#LOCAL1"],
    });
  });

  it("does not expose a newer backup schema as restorable data", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloud,
      state_schema_version: 2,
    });

    const result = await inspectOwnerProgressionBackup(client);

    expect(result).toMatchObject({
      status: "unsupported_schema",
      direction: "newer",
      backup: { revision: 5, stateSchemaVersion: 2 },
    });
  });

  it("rejects malformed nested village state", async () => {
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      ...cloud,
      state: {
        ...state,
        accounts: [{
          ...state.accounts[0],
          progression: { ...state.accounts[0]!.progression, upgrades: undefined },
        }],
      },
    });

    const result = await inspectOwnerProgressionBackup(client);

    expect(result).toMatchObject({
      status: "invalid_backup",
      revision: 5,
      reason: "INVALID_PROGRESSION_SNAPSHOT_COLLECTION:upgrades",
    });
  });
});
