import { toClerkUserId, type ClerkUserId } from "@/types/identity";

/** Owner identity exists only while the Clerk session is installed in this JS runtime. */
let authenticatedOwnerId: ClerkUserId | null = null;

export function setAuthenticatedOwnerId(ownerId: string): void {
  authenticatedOwnerId = toClerkUserId(ownerId);
}

/**
 * A cleanup from an older Clerk render must not clear a newer user's session.
 */
export function clearAuthenticatedOwnerId(expectedOwnerId?: string): void {
  if (
    expectedOwnerId !== undefined &&
    authenticatedOwnerId !== expectedOwnerId
  ) {
    return;
  }

  authenticatedOwnerId = null;
}

export function assertAuthenticatedOwnerId(expectedOwnerId: ClerkUserId): void {
  if (authenticatedOwnerId !== expectedOwnerId) {
    throw new Error("AUTHENTICATED_OWNER_CHANGED");
  }
}

export function requireAuthenticatedOwnerId(): ClerkUserId {
  if (!authenticatedOwnerId) {
    throw new Error("AUTHENTICATED_OWNER_REQUIRED");
  }

  return authenticatedOwnerId;
}
