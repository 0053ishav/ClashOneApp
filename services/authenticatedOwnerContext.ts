import { toClerkUserId, type ClerkUserId } from "@/types/identity";

const authenticatedOwnerContextBrand: unique symbol = Symbol("AuthenticatedOwnerContext");

export type AuthenticatedOwnerContext = Readonly<{
  ownerUserId: ClerkUserId;
  [authenticatedOwnerContextBrand]: true;
}>;

let authenticatedOwnerContext: AuthenticatedOwnerContext | null = null;

export function setAuthenticatedOwnerId(
  ownerId: string,
): AuthenticatedOwnerContext {
  const ownerUserId = toClerkUserId(ownerId);

  // Session refreshes and same-user session replacements do not change the
  // data owner. Preserve the capability identity until the Clerk user changes.
  if (authenticatedOwnerContext?.ownerUserId === ownerUserId) {
    return authenticatedOwnerContext;
  }

  authenticatedOwnerContext = Object.freeze({
    ownerUserId,
    [authenticatedOwnerContextBrand]: true,
  });
  return authenticatedOwnerContext;
}

export function clearAuthenticatedOwnerId(): void {
  authenticatedOwnerContext = null;
}

/** Cleanup only the exact session that installed the effect. */
export function clearAuthenticatedOwnerContext(
  expectedContext: AuthenticatedOwnerContext,
): void {
  if (authenticatedOwnerContext !== expectedContext) return;
  authenticatedOwnerContext = null;
}

export function captureAuthenticatedOwnerContext(): AuthenticatedOwnerContext {
  if (!authenticatedOwnerContext) throw new Error("AUTHENTICATED_OWNER_REQUIRED");
  return authenticatedOwnerContext;
}

export function assertAuthenticatedOwnerContext(
  expectedContext: AuthenticatedOwnerContext,
): void {
  if (authenticatedOwnerContext !== expectedContext) {
    throw new Error("AUTHENTICATED_OWNER_CHANGED");
  }
}

/** Synchronous storage-key helper; async repositories should capture a context. */
export function requireAuthenticatedOwnerId(): ClerkUserId {
  return captureAuthenticatedOwnerContext().ownerUserId;
}
