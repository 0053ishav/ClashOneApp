import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  clearAuthenticatedOwnerContext,
  clearAuthenticatedOwnerId,
  requireAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

describe("authenticatedOwnerContext", () => {
  afterEach(() => clearAuthenticatedOwnerId());

  it("fails closed without an authenticated Clerk owner", () => {
    clearAuthenticatedOwnerId();
    expect(() => captureAuthenticatedOwnerContext()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
  });

  it("provides the owner installed by the authenticated boundary", () => {
    setAuthenticatedOwnerId("user_first");

    expect(requireAuthenticatedOwnerId()).toBe("user_first");
    expect(captureAuthenticatedOwnerContext().ownerUserId).toBe("user_first");
  });

  it("does not let stale cleanup clear a newer session, even for the same user", () => {
    setAuthenticatedOwnerId("user_first");
    const staleContext = captureAuthenticatedOwnerContext();
    setAuthenticatedOwnerId("user_first");
    const currentContext = captureAuthenticatedOwnerContext();

    clearAuthenticatedOwnerContext(staleContext);

    expect(captureAuthenticatedOwnerContext()).toBe(currentContext);
    expect(requireAuthenticatedOwnerId()).toBe("user_first");
  });

  it("invalidates a captured context when the session is replaced", () => {
    setAuthenticatedOwnerId("user_first");
    const previousContext = captureAuthenticatedOwnerContext();

    setAuthenticatedOwnerId("user_first");

    expect(() => assertAuthenticatedOwnerContext(previousContext)).toThrow(
      "AUTHENTICATED_OWNER_CHANGED",
    );
  });

  it("clears the owner on sign-out", () => {
    setAuthenticatedOwnerId("user_first");
    const previousContext = captureAuthenticatedOwnerContext();
    clearAuthenticatedOwnerId();

    expect(() => requireAuthenticatedOwnerId()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
    expect(() => assertAuthenticatedOwnerContext(previousContext)).toThrow(
      "AUTHENTICATED_OWNER_CHANGED",
    );
  });
});
