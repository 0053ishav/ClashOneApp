import { toClerkUserId, type ClerkUserId } from "@/types/identity";

/**
 * The currently authenticated Clerk owner for this JS runtime.
 *
 * The owner is installed only at the authenticated application boundary.
 * Persistence services fail closed while Clerk is restoring, signed out, or
 * between users. Each service captures this value once per operation.
 */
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

export function requireAuthenticatedOwnerId(): ClerkUserId {
  if (!authenticatedOwnerId) {
    throw new Error("AUTHENTICATED_OWNER_REQUIRED");
  }

  return authenticatedOwnerId;
}
