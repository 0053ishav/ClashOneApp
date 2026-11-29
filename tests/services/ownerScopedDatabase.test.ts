jest.mock("@/db/database", () => ({
  getDB: jest.fn(),
}));

jest.mock("@/storage/mmkv", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));

import { getDB } from "@/db/database";
import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import {
  assertAuthenticatedOwnerContext,
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

describe("openAuthenticatedOwnerDatabase", () => {
  beforeEach(() => {
    clearAuthenticatedOwnerId();
    jest.clearAllMocks();
  });

  afterEach(() => clearAuthenticatedOwnerId());

  it("fails closed before opening SQLite when no Clerk owner exists", async () => {
    await expect(openAuthenticatedOwnerDatabase()).rejects.toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
    expect(getDB).not.toHaveBeenCalled();
  });

  it("rejects a database open that completes after the Clerk owner changes", async () => {
    let resolveDatabase!: (database: object) => void;
    (getDB as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveDatabase = resolve;
      }),
    );

    setAuthenticatedOwnerId("user_alpha");
    const opening = openAuthenticatedOwnerDatabase();

    setAuthenticatedOwnerId("user_beta");
    resolveDatabase({});

    await expect(opening).rejects.toThrow("AUTHENTICATED_OWNER_CHANGED");
  });

  it("rejects a stale context even when the same Clerk user signs in again", async () => {
    let resolveDatabase!: (database: object) => void;
    (getDB as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveDatabase = resolve;
      }),
    );

    setAuthenticatedOwnerId("user_alpha");
    const opening = openAuthenticatedOwnerDatabase();

    setAuthenticatedOwnerId("user_alpha");
    resolveDatabase({});

    await expect(opening).rejects.toThrow("AUTHENTICATED_OWNER_CHANGED");
  });

  it("returns the database and captured owner while the same session remains active", async () => {
    const database = {};
    (getDB as jest.Mock).mockResolvedValue(database);
    setAuthenticatedOwnerId("user_alpha");

    const opened = await openAuthenticatedOwnerDatabase();
    expect(opened.ownerUserId).toBe("user_alpha");
    expect(opened.db).toBe(database);
    expect(() => assertAuthenticatedOwnerContext(opened.ownerContext)).not.toThrow();
  });
});
