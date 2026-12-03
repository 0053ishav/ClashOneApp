import {
  createClerkAccessTokenProvider,
  createOwnerScopedClerkAccessTokenProvider,
} from "@/services/supabase/supabaseClient";

describe("createClerkAccessTokenProvider", () => {
  it("retrieves the current Clerk token when Supabase requests it", async () => {
    const getToken = jest.fn().mockResolvedValue("clerk-session-token");
    const accessToken = createClerkAccessTokenProvider(getToken);

    await expect(accessToken()).resolves.toBe("clerk-session-token");
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it("returns null when Clerk has no active session token", async () => {
    const accessToken = createClerkAccessTokenProvider(
      jest.fn().mockResolvedValue(null),
    );

    await expect(accessToken()).resolves.toBeNull();
  });

  it("does not cache a token across requests", async () => {
    const getToken = jest
      .fn()
      .mockResolvedValueOnce("first-token")
      .mockResolvedValueOnce("second-token");
    const accessToken = createClerkAccessTokenProvider(getToken);

    await expect(accessToken()).resolves.toBe("first-token");
    await expect(accessToken()).resolves.toBe("second-token");
    expect(getToken).toHaveBeenCalledTimes(2);
  });
});


describe("createOwnerScopedClerkAccessTokenProvider", () => {
  it("returns a token while the original Clerk owner is still active", async () => {
    const getToken = jest.fn().mockResolvedValue("owner-a-token");
    const getCurrentOwnerId = jest.fn().mockReturnValue("user_a");
    const accessToken = createOwnerScopedClerkAccessTokenProvider(
      getToken,
      "user_a",
      getCurrentOwnerId,
    );

    await expect(accessToken()).resolves.toBe("owner-a-token");
    expect(getCurrentOwnerId).toHaveBeenCalledTimes(1);
  });

  it("rejects a stale client's token after the active Clerk owner changes", async () => {
    const getToken = jest.fn().mockResolvedValue("owner-b-token");
    const getCurrentOwnerId = jest.fn().mockReturnValue("user_b");
    const accessToken = createOwnerScopedClerkAccessTokenProvider(
      getToken,
      "user_a",
      getCurrentOwnerId,
    );

    await expect(accessToken()).rejects.toThrow("AUTHENTICATED_OWNER_CHANGED");
  });
});
