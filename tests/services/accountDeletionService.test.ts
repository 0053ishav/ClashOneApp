jest.mock("@/db/database", () => ({
  getDB: jest.fn(),
}));

import { getDB } from "@/db/database";
import { deleteClashOneAccountData } from "@/services/accountDeletionService";
import {
  captureAuthenticatedOwnerContext,
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";
import { storage } from "@/storage/mmkv";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";

describe("deleteClashOneAccountData", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearAuthenticatedOwnerId();
  });

  afterEach(() => clearAuthenticatedOwnerId());

  it("deletes only the authenticated owner's cloud, SQLite, and MMKV data", async () => {
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const database = {
      runAsync: jest.fn(async (sql: string, params: unknown[]) => {
        statements.push({ sql, params });
      }),
      withTransactionAsync: jest.fn(async (callback: () => Promise<void>) => {
        await callback();
      }),
    };
    (getDB as jest.Mock).mockResolvedValue(database);

    const not = jest.fn().mockResolvedValue({ error: null });
    const deleteRows = jest.fn().mockReturnValue({ not });
    const from = jest.fn().mockReturnValue({ delete: deleteRows });
    const client = { from } as unknown as ClashOneSupabaseClient;

    (storage.getAllKeys as jest.Mock).mockReturnValue([
      "player_profile_user_alpha",
      "feature_votes_user_alpha",
      "player_profile_user_beta",
      "entities_global_manifest_version",
    ]);

    setAuthenticatedOwnerId("user_alpha");
    const ownerContext = captureAuthenticatedOwnerContext();

    await deleteClashOneAccountData(client, ownerContext);

    expect(from).toHaveBeenNthCalledWith(1, "owner_progression_backups");
    expect(from).toHaveBeenNthCalledWith(2, "player_accounts");
    expect(not).toHaveBeenNthCalledWith(1, "owner_user_id", "is", null);
    expect(not).toHaveBeenNthCalledWith(2, "player_tag", "is", null);
    expect(database.withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(statements).toHaveLength(15);
    expect(statements[statements.length - 2]?.sql).toContain("DELETE FROM progression_sync_state");
    expect(statements[statements.length - 1]?.sql).toContain("DELETE FROM owner_progression_backup_state");
    expect(statements.every((statement) =>
      statement.sql.includes("WHERE owner_user_id = ?") &&
      statement.params[0] === "user_alpha"
    )).toBe(true);
    expect(storage.remove).toHaveBeenCalledWith("player_profile_user_alpha");
    expect(storage.remove).toHaveBeenCalledWith("feature_votes_user_alpha");
    expect(storage.remove).not.toHaveBeenCalledWith("player_profile_user_beta");
    expect(storage.remove).not.toHaveBeenCalledWith("entities_global_manifest_version");
  });

  it("fails closed when the captured owner session changes before database cleanup", async () => {
    const database = {
      runAsync: jest.fn(),
      withTransactionAsync: jest.fn(),
    };
    (getDB as jest.Mock).mockResolvedValue(database);
    setAuthenticatedOwnerId("user_alpha");
    const ownerContext = require("@/services/authenticatedOwnerContext")
      .captureAuthenticatedOwnerContext();

    setAuthenticatedOwnerId("user_beta");

    await expect(deleteClashOneAccountData(null, ownerContext)).rejects.toThrow(
      "AUTHENTICATED_OWNER_CHANGED",
    );
    expect(database.withTransactionAsync).not.toHaveBeenCalled();
  });
});
