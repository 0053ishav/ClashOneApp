import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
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

  it("preserves the same owner capability across same-user session refreshes", () => {
    const initialContext = setAuthenticatedOwnerId("user_first");
    const refreshedContext = setAuthenticatedOwnerId("user_first");

    expect(refreshedContext).toBe(initialContext);
    expect(captureAuthenticatedOwnerContext()).toBe(initialContext);
    expect(() => assertAuthenticatedOwnerContext(initialContext)).not.toThrow();
  });

  it("invalidates a captured context when the Clerk owner changes", () => {
    setAuthenticatedOwnerId("user_first");
    const previousContext = captureAuthenticatedOwnerContext();

    setAuthenticatedOwnerId("user_second");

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
