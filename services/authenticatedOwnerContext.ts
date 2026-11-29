import { toClerkUserId, type ClerkUserId } from "@/types/identity";

const authenticatedOwnerContextBrand: unique symbol = Symbol("AuthenticatedOwnerContext");

export type AuthenticatedOwnerContext = Readonly<{
  ownerUserId: ClerkUserId;
  [authenticatedOwnerContextBrand]: true;
}>;

let authenticatedOwnerContext: AuthenticatedOwnerContext | null = null;

export function setAuthenticatedOwnerId(ownerId: string): void {
  authenticatedOwnerContext = Object.freeze({
    ownerUserId: toClerkUserId(ownerId),
    [authenticatedOwnerContextBrand]: true,
  });
}

export function clearAuthenticatedOwnerId(expectedOwnerId?: string): void {
  if (
    expectedOwnerId !== undefined &&
    authenticatedOwnerContext?.ownerUserId !== expectedOwnerId
  ) return;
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
