import {
  clearAuthenticatedOwnerId,
  requireAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

describe("authenticatedOwnerContext", () => {
  afterEach(() => clearAuthenticatedOwnerId());

  it("fails closed without an authenticated Clerk owner", () => {
    clearAuthenticatedOwnerId();
    expect(() => requireAuthenticatedOwnerId()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
  });

  it("provides the owner installed by the authenticated boundary", () => {
    setAuthenticatedOwnerId("user_first");

    expect(requireAuthenticatedOwnerId()).toBe("user_first");
  });

  it("does not let stale cleanup clear a newer owner's context", () => {
    setAuthenticatedOwnerId("user_first");
    setAuthenticatedOwnerId("user_second");
    clearAuthenticatedOwnerId("user_first");

    expect(requireAuthenticatedOwnerId()).toBe("user_second");
  });

  it("does not restore private access after the in-memory Clerk context is cleared", () => {
    setAuthenticatedOwnerId("user_widget");
    clearAuthenticatedOwnerId();

    expect(() => requireAuthenticatedOwnerId()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
  });

  it("clears the owner on sign-out", () => {
    setAuthenticatedOwnerId("user_first");
    clearAuthenticatedOwnerId();

    expect(() => requireAuthenticatedOwnerId()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
  });
});
