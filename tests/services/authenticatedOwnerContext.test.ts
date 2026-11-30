import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  clearAuthenticatedOwnerContext,
  clearAuthenticatedOwnerId,
  setAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

describe("authenticated owner context", () => {
  beforeEach(() => {
    clearAuthenticatedOwnerId();
  });

  it("preserves the same owner capability across same-user session refreshes", () => {
    const initial = setAuthenticatedOwnerId("user_123");
    const refreshedSession = setAuthenticatedOwnerId("user_123");

    expect(refreshedSession).toBe(initial);
    expect(captureAuthenticatedOwnerContext()).toBe(initial);
    expect(() => assertAuthenticatedOwnerContext(initial)).not.toThrow();
  });

  it("invalidates an in-flight owner capability when the Clerk user changes", () => {
    const previousOwner = setAuthenticatedOwnerId("user_123");
    const nextOwner = setAuthenticatedOwnerId("user_456");

    expect(nextOwner).not.toBe(previousOwner);
    expect(() => assertAuthenticatedOwnerContext(previousOwner)).toThrow(
      "AUTHENTICATED_OWNER_CHANGED",
    );
    expect(() => assertAuthenticatedOwnerContext(nextOwner)).not.toThrow();
  });

  it("does not let stale effect cleanup clear a newer owner's context", () => {
    const previousOwner = setAuthenticatedOwnerId("user_123");
    const nextOwner = setAuthenticatedOwnerId("user_456");

    clearAuthenticatedOwnerContext(previousOwner);

    expect(captureAuthenticatedOwnerContext()).toBe(nextOwner);
  });

  it("requires an authenticated owner before capturing context", () => {
    expect(() => captureAuthenticatedOwnerContext()).toThrow(
      "AUTHENTICATED_OWNER_REQUIRED",
    );
  });
});
