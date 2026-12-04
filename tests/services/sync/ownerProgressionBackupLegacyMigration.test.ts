import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { listPlayerAccounts } from "@/services/supabase/playerAccountRepository";
import { getProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";
import {
  getOwnerProgressionBackup,
  saveOwnerProgressionBackup,
  OwnerProgressionBackupConflictError,
} from "@/services/supabase/ownerProgressionBackupRepository";
import { migrateLegacyCloudSnapshotsToOwnerBackup } from "@/services/sync/ownerProgressionBackupLegacyMigration";

jest.mock("@/services/supabase/playerAccountRepository", () => ({
  listPlayerAccounts: jest.fn(),
}));
jest.mock("@/services/supabase/progressionSnapshotRepository", () => ({
  getProgressionSnapshot: jest.fn(),
}));
jest.mock("@/services/supabase/ownerProgressionBackupRepository", () => ({
  getOwnerProgressionBackup: jest.fn(),
  saveOwnerProgressionBackup: jest.fn(),
  OwnerProgressionBackupConflictError: class OwnerProgressionBackupConflictError extends Error {
    constructor(expectedRevision: number | null, currentRevision: number | null) {
      super("owner backup conflict");
      Object.assign(this, { expectedRevision, currentRevision });
    }
  },
}));

const client = {} as ClashOneSupabaseClient;
const emptyProgression = {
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

describe("ownerProgressionBackupLegacyMigration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (listPlayerAccounts as jest.Mock).mockResolvedValue([
      { player_tag: "#AAA123", account_name: "Main", display_color: "#fff" },
      { player_tag: "#BBB123", account_name: "Builder", display_color: "#000" },
    ]);
    (getProgressionSnapshot as jest.Mock).mockResolvedValue(null);
    (saveOwnerProgressionBackup as jest.Mock).mockResolvedValue({
      revision: 1,
      state_schema_version: 1,
    });
  });

  it("copies all linked cloud villages into one owner backup without mutating legacy snapshots", async () => {
    await migrateLegacyCloudSnapshotsToOwnerBackup(client);

    expect(saveOwnerProgressionBackup).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        expectedRevision: null,
        stateSchemaVersion: 1,
        state: {
          format: "clash-one.owner-progression",
          accounts: [
            expect.objectContaining({
              playerTag: "#AAA123",
              accountName: "Main",
              progression: emptyProgression,
            }),
            expect.objectContaining({
              playerTag: "#BBB123",
              accountName: "Builder",
              progression: emptyProgression,
            }),
          ],
        },
      }),
    );
  });

  it("does not create an empty owner record when no cloud accounts exist", async () => {
    (listPlayerAccounts as jest.Mock).mockResolvedValue([]);

    await expect(migrateLegacyCloudSnapshotsToOwnerBackup(client)).resolves.toBeNull();
    expect(saveOwnerProgressionBackup).not.toHaveBeenCalled();
  });

  it("refuses to migrate unsupported legacy snapshot schemas", async () => {
    (getProgressionSnapshot as jest.Mock).mockResolvedValue({
      state_schema_version: 2,
      state: { format: "future" },
    });

    await expect(migrateLegacyCloudSnapshotsToOwnerBackup(client)).rejects.toThrow(
      "LEGACY_PROGRESS_BACKUP_SCHEMA_UNSUPPORTED:#AAA123",
    );
    expect(saveOwnerProgressionBackup).not.toHaveBeenCalled();
  });

  it("reuses the owner record created by a concurrent migration", async () => {
    (saveOwnerProgressionBackup as jest.Mock).mockRejectedValue(
      new OwnerProgressionBackupConflictError(null, 4),
    );
    (getOwnerProgressionBackup as jest.Mock).mockResolvedValue({ revision: 4 });

    await expect(migrateLegacyCloudSnapshotsToOwnerBackup(client)).resolves.toEqual({
      revision: 4,
    });
  });
});
