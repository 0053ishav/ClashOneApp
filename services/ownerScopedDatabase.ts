import { getDB } from "@/db/database";
import {
  assertAuthenticatedOwnerId,
  requireAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";

/**
 * Open SQLite for the current Clerk owner.
 *
 * The owner is captured before the asynchronous database open and revalidated
 * afterwards so a sign-out/account switch cannot start a stale repository
 * operation against the previous session.
 */
export async function openAuthenticatedOwnerDatabase() {
  const ownerUserId = requireAuthenticatedOwnerId();
  const db = await getDB();
  assertAuthenticatedOwnerId(ownerUserId);
  return { ownerUserId, db } as const;
}
