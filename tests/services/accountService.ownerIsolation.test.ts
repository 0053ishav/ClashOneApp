jest.mock("@/storage/mmkv", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));

jest.mock("@/db/database", () => ({
  getDB: jest.fn(),
}));

import { getDB } from "@/db/database";
import {
  addAccount,
  getAccountByTag,
  getAccounts,
} from "@/services/accountService";
import {
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

type MockDb = {
  getAllAsync: jest.Mock;
  getFirstAsync: jest.Mock;
  runAsync: jest.Mock;
};

describe("accountService owner isolation", () => {
  let db: MockDb;

  beforeEach(() => {
    clearAuthenticatedOwnerId();
    jest.clearAllMocks();
    db = {
      getAllAsync: jest.fn().mockResolvedValue([]),
      getFirstAsync: jest.fn().mockResolvedValue(null),
      runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
    };
    (getDB as jest.Mock).mockResolvedValue(db);
  });

  afterEach(() => clearAuthenticatedOwnerId());

  it("requires a Clerk owner before opening the private database", async () => {
    await expect(getAccounts()).rejects.toThrow("AUTHENTICATED_OWNER_REQUIRED");
    expect(getDB).not.toHaveBeenCalled();
  });

  it("lists only accounts belonging to the authenticated owner", async () => {
    setAuthenticatedOwnerId("user_alpha");

    await getAccounts();

    expect(db.getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ?"),
      ["user_alpha"],
    );
  });

  it("uses the current Clerk owner when looking up a village tag", async () => {
    setAuthenticatedOwnerId("user_alpha");
    await getAccountByTag("#SAME");

    setAuthenticatedOwnerId("user_beta");
    await getAccountByTag("#SAME");

    expect(db.getFirstAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("WHERE owner_user_id = ? AND player_tag = ?"),
      ["user_alpha", "#SAME"],
    );
    expect(db.getFirstAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("WHERE owner_user_id = ? AND player_tag = ?"),
      ["user_beta", "#SAME"],
    );
  });

  it("writes the authenticated owner into the composite account identity", async () => {
    setAuthenticatedOwnerId("user_alpha");

    await addAccount("#SAME", "Main", "#ffffff", 17, 6, 2);

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("(owner_user_id, player_tag"),
      ["user_alpha", "#SAME", "Main", "#ffffff", 17, 6, 2, expect.any(Number)],
    );
  });
});
