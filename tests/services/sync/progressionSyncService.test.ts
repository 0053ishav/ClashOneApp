import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";

import { captureAuthenticatedOwnerContext, assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { createPlayerAccount, listPlayerAccounts } from "@/services/supabase/playerAccountRepository";
import { saveProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";
import { exportLocalProgressionSnapshot } from "@/services/sync/progressionSnapshotExporter";
import { syncLocalProgressionToCloud } from "@/services/sync/progressionSyncService";

jest.mock("@/services/authenticatedOwnerContext", () => ({
  captureAuthenticatedOwnerContext: jest.fn(),
  assertAuthenticatedOwnerContext: jest.fn(),
}));

jest.mock("@/services/ownerScopedDatabase", () => ({
  openAuthenticatedOwnerDatabase: jest.fn(),
}));

jest.mock("@/services/supabase/playerAccountRepository", () => ({
  createPlayerAccount: jest.fn(),
  listPlayerAccounts: jest.fn(),
}));

jest.mock("@/services/supabase/progressionSnapshotRepository", () => ({
  saveProgressionSnapshot: jest.fn(),
}));

jest.mock("@/services/sync/progressionSnapshotExporter", () => ({
  exportLocalProgressionSnapshot: jest.fn(),
}));

const playerTag = "#ABC123" as PlayerTag;
const ownerContext = { ownerUserId: "user_123" };
const client = {} as ClashOneSupabaseClient;
const db = { getFirstAsync: jest.fn() };

describe("progressionSyncService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (captureAuthenticatedOwnerContext as jest.Mock).mockReturnValue(ownerContext);
    (openAuthenticatedOwnerDatabase as jest.Mock).mockResolvedValue({
      ownerContext,
      ownerUserId: ownerContext.ownerUserId,
      db,
    });
    db.getFirstAsync.mockResolvedValue({
      player_tag: playerTag,
      account_name: "Main",
      display_color: "#FFCC00",
    });
    (listPlayerAccounts as jest.Mock).mockResolvedValue([]);
    (createPlayerAccount as jest.Mock).mockResolvedValue({});
    (exportLocalProgressionSnapshot as jest.Mock).mockResolvedValue({
      state: { format: "clash-one.progression", upgrades: [] },
      stateSchemaVersion: 1,
      clientUpdatedAt: "2026-12-02T10:00:00.000Z",
    });
    (saveProgressionSnapshot as jest.Mock).mockResolvedValue({
      revision: 2,
      state_schema_version: 1,
      updated_at: "2026-12-02T10:00:01.000Z",
    });
  });

  it("creates the cloud account parent then saves the explicit local snapshot", async () => {
    const result = await syncLocalProgressionToCloud({
      client,
      playerTag,
      expectedRevision: null,
    });

    expect(createPlayerAccount).toHaveBeenCalledWith(client, {
      playerTag,
      accountName: "Main",
      displayColor: "#FFCC00",
    });
    expect(exportLocalProgressionSnapshot).toHaveBeenCalledWith(playerTag);
    expect(saveProgressionSnapshot).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        playerTag,
        stateSchemaVersion: 1,
        expectedRevision: null,
        clientUpdatedAt: "2026-12-02T10:00:00.000Z",
      }),
    );
    expect(result).toEqual({
      revision: 2,
      stateSchemaVersion: 1,
      updatedAt: "2026-12-02T10:00:01.000Z",
    });
    expect(assertAuthenticatedOwnerContext).toHaveBeenCalled();
  });

  it("does not recreate an existing cloud account and preserves CAS revision", async () => {
    (listPlayerAccounts as jest.Mock).mockResolvedValue([
      { player_tag: playerTag },
    ]);

    await syncLocalProgressionToCloud({
      client,
      playerTag,
      expectedRevision: 7,
    });

    expect(createPlayerAccount).not.toHaveBeenCalled();
    expect(saveProgressionSnapshot).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ expectedRevision: 7 }),
    );
  });

  it("does not export or upload when the local account is missing", async () => {
    db.getFirstAsync.mockResolvedValue(null);

    await expect(
      syncLocalProgressionToCloud({
        client,
        playerTag,
        expectedRevision: null,
      }),
    ).rejects.toThrow("SYNC_ACCOUNT_NOT_FOUND");

    expect(listPlayerAccounts).not.toHaveBeenCalled();
    expect(exportLocalProgressionSnapshot).not.toHaveBeenCalled();
    expect(saveProgressionSnapshot).not.toHaveBeenCalled();
  });

  it("rethrows non-unique cloud account creation failures", async () => {
    (createPlayerAccount as jest.Mock).mockRejectedValue({
      code: "42501",
      message: "permission denied",
    });

    await expect(
      syncLocalProgressionToCloud({
        client,
        playerTag,
        expectedRevision: null,
      }),
    ).rejects.toEqual({ code: "42501", message: "permission denied" });

    expect(exportLocalProgressionSnapshot).not.toHaveBeenCalled();
    expect(saveProgressionSnapshot).not.toHaveBeenCalled();
  });
});
