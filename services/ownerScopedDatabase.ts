import { getDB } from "@/db/database";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";

/**
 * Capture the active Clerk capability before opening SQLite, then verify that
 * exact session is still active before a repository starts its operation.
 */
export async function openAuthenticatedOwnerDatabase() {
  const ownerContext = captureAuthenticatedOwnerContext();
  const db = await getDB();
  assertAuthenticatedOwnerContext(ownerContext);
  return { ownerContext, ownerUserId: ownerContext.ownerUserId, db } as const;
}
