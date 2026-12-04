import { getAccounts } from "@/services/accountService";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { exportLocalProgressionSnapshot } from "@/services/sync/progressionSnapshotExporter";
import { exportLocalOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupExporter";

jest.mock("@/services/accountService", () => ({ getAccounts: jest.fn() }));
jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/sync/progressionSnapshotExporter", () => ({
  exportLocalProgressionSnapshot: jest.fn(),
}));

const ownerContext = { ownerUserId: "user_123" };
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

describe("ownerProgressionBackupExporter", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (getAccounts as jest.Mock).mockResolvedValue([
      {
        tag: "#AAA123",
        name: "Home",
        color: "#fff",
        townhall: 18,
        builderCount: 6,
        builderBaseBuilderCount: 2,
      },
      {
        tag: "#BBB123",
        name: "Builder",
        color: "#000",
        townhall: 10,
        builderCount: 5,
        builderBaseBuilderCount: 3,
      },
    ]);
    (exportLocalProgressionSnapshot as jest.Mock).mockResolvedValue({
      state: progression,
      stateSchemaVersion: 1,
      clientUpdatedAt: "2026-12-04T10:00:00.000Z",
    });
  });

  it("exports every linked village through the canonical progression exporter", async () => {
    const result = await exportLocalOwnerProgressionBackup();

    expect(exportLocalProgressionSnapshot).toHaveBeenCalledTimes(2);
    expect(exportLocalProgressionSnapshot).toHaveBeenNthCalledWith(1, "#AAA123");
    expect(exportLocalProgressionSnapshot).toHaveBeenNthCalledWith(2, "#BBB123");
    expect(result.state.accounts).toMatchObject([
      {
        playerTag: "#AAA123",
        accountName: "Home",
        townHallLevel: 18,
        builderCount: 6,
        builderBaseBuilderCount: 2,
        progression,
      },
      {
        playerTag: "#BBB123",
        accountName: "Builder",
        townHallLevel: 10,
        builderCount: 5,
        builderBaseBuilderCount: 3,
        progression,
      },
    ]);
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });
});
