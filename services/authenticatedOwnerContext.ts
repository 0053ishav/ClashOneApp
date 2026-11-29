import { storage } from "@/storage/mmkv";
import { toClerkUserId, type ClerkUserId } from "@/types/identity";

const LOCAL_OWNER_STORAGE_KEY = "clash_one_local_owner_id";

/**
 * Current local data partition for this JS runtime.
 *
 * The foreground app installs it from Clerk after session restoration. The
 * Android widget headless task may restore the last signed-in owner from
 * MMKV; sign-out removes that persisted binding. This is a local partition
 * selector, not a substitute for backend authorization.
 */
let authenticatedOwnerId: ClerkUserId | null = null;

export function setAuthenticatedOwnerId(ownerId: string): void {
  authenticatedOwnerId = toClerkUserId(ownerId);
  storage.set(LOCAL_OWNER_STORAGE_KEY, authenticatedOwnerId);
}

/**
 * A cleanup from an older Clerk render must not clear a newer user's session.
 * persist=false is used while Clerk is restoring so the headless widget can
 * retain the last local partition until auth restoration resolves.
 */
export function clearAuthenticatedOwnerId(
  expectedOwnerId?: string,
  persist = true,
): void {
  if (
    expectedOwnerId !== undefined &&
    authenticatedOwnerId !== expectedOwnerId
  ) {
    return;
  }

  authenticatedOwnerId = null;
  if (persist) {
    const storedOwnerId = storage.getString(LOCAL_OWNER_STORAGE_KEY);
    if (
      expectedOwnerId === undefined ||
      storedOwnerId === expectedOwnerId
    ) {
      storage.remove(LOCAL_OWNER_STORAGE_KEY);
    }
  }
}

/** Restore the last signed-in local partition for an Android headless task. */
export function restoreLocalOwnerContext(): ClerkUserId | null {
  if (authenticatedOwnerId) return authenticatedOwnerId;

  const storedOwnerId = storage.getString(LOCAL_OWNER_STORAGE_KEY);
  if (!storedOwnerId) return null;

  try {
    authenticatedOwnerId = toClerkUserId(storedOwnerId);
    return authenticatedOwnerId;
  } catch {
    storage.remove(LOCAL_OWNER_STORAGE_KEY);
    return null;
  }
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
