import type * as SQLite from "expo-sqlite";
import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { exportProgressionSnapshotFromOwnerDatabase } from "@/services/sync/progressionSnapshotExporter";
import { exportLocalOwnerProgressionBackup } from "@/services/sync/ownerProgressionBackupExporter";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));
jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));
jest.mock("@/services/sync/progressionSnapshotExporter", () => ({
  exportProgressionSnapshotFromOwnerDatabase: jest.fn(),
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
const accounts = [
  {
    player_tag: "#AAA123",
    account_name: "Home",
    display_color: "#fff",
    townhall_level: 18,
    builder_count: 6,
    builder_base_builder_count: 2,
  },
  {
    player_tag: "#BBB123",
    account_name: "Builder",
    display_color: "#000",
    townhall_level: 10,
    builder_count: 5,
    builder_base_builder_count: 3,
  },
];

describe("ownerProgressionBackupExporter", () => {
  const getAllAsync = jest.fn();
  const txn = { getAllAsync };
  const db = {
    withExclusiveTransactionAsync: jest.fn(async (task: (database: typeof txn) => Promise<void>) => {
      await task(txn);
    }),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db: db as unknown as SQLite.SQLiteDatabase,
    });
    getAllAsync.mockResolvedValue(accounts);
    (exportProgressionSnapshotFromOwnerDatabase as jest.Mock).mockResolvedValue(progression);
  });

  it("captures every linked village through one shared SQLite transaction", async () => {
    const result = await exportLocalOwnerProgressionBackup();

    expect(db.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(exportProgressionSnapshotFromOwnerDatabase).toHaveBeenCalledTimes(2);
    expect(exportProgressionSnapshotFromOwnerDatabase).toHaveBeenNthCalledWith(
      1,
      txn,
      ownerContext.ownerUserId,
      "#AAA123",
    );
    expect(exportProgressionSnapshotFromOwnerDatabase).toHaveBeenNthCalledWith(
      2,
      txn,
      ownerContext.ownerUserId,
      "#BBB123",
    );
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
