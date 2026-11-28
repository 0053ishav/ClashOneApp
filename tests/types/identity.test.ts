import {
  createUserAccountKey,
  toClerkUserId,
  toPlayerTag,
} from "@/types/identity";

describe("user-owned identity primitives", () => {
  it("requires a non-empty Clerk subject", () => {
    expect(toClerkUserId("user_123")).toBe("user_123");
    expect(() => toClerkUserId("  ")).toThrow("INVALID_CLERK_USER_ID");
    expect(() => toClerkUserId(undefined)).toThrow("INVALID_CLERK_USER_ID");
  });

  it("normalizes player tags without treating them as owners", () => {
    expect(toPlayerTag("#abc123")).toBe("#ABC123");
    expect(toPlayerTag("abc123")).toBe("#ABC123");
    expect(() => toPlayerTag(" ")).toThrow("INVALID_PLAYER_TAG");
    expect(() => toPlayerTag("#")).toThrow("INVALID_PLAYER_TAG");
    expect(() => toPlayerTag("#bad tag")).toThrow("INVALID_PLAYER_TAG");
  });

  it("models ownership as a Clerk user and a player tag", () => {
    const firstOwner = toClerkUserId("user_first");
    const secondOwner = toClerkUserId("user_second");
    const samePlayer = toPlayerTag("#P0LYMORPH");

    expect(createUserAccountKey(firstOwner, samePlayer)).toEqual({
      ownerUserId: "user_first",
      playerTag: "#P0LYMORPH",
    });

    expect(createUserAccountKey(firstOwner, samePlayer)).not.toEqual(
      createUserAccountKey(secondOwner, samePlayer),
    );
  });
});
