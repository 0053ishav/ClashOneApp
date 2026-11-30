import { createClerkAccessTokenProvider } from "@/services/supabase/supabaseClient";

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
