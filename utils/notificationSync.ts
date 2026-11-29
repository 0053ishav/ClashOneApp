import { scheduleAllNotifications } from "@/engine/notifications/notificationEngine";
import { getAccounts } from "@/services/accountService";
import {
  assertAuthenticatedOwnerId,
  requireAuthenticatedOwnerId,
} from "@/services/authenticatedOwnerContext";
import { getNotificationsEnabled } from "@/storage/notificationConfig";
import type { ClerkUserId } from "@/types/identity";
import * as Notifications from "expo-notifications";

let isRunning = false;
let pendingOwnerId: ClerkUserId | null = null;

export async function resyncNotifications(): Promise<void> {
  let ownerUserId: ClerkUserId;

  try {
    ownerUserId = requireAuthenticatedOwnerId();
  } catch {
    return;
  }

  if (isRunning) {
    pendingOwnerId = ownerUserId;
    return;
  }

  isRunning = true;

  try {
    if (!getNotificationsEnabled()) return;

    const accounts = await getAccounts();
    assertAuthenticatedOwnerId(ownerUserId);

    await scheduleAllNotifications(accounts);
    assertAuthenticatedOwnerId(ownerUserId);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "AUTHENTICATED_OWNER_CHANGED"
    ) {
      // A stale owner may have completed scheduling after the auth boundary
      // changed. Remove that schedule, then process the latest owner's request.
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
      try {
        pendingOwnerId = requireAuthenticatedOwnerId();
      } catch {
        pendingOwnerId = null;
      }
    } else {
      console.warn("Notification resync failed:", error);
    }
  } finally {
    isRunning = false;

    const nextOwnerId = pendingOwnerId;
    pendingOwnerId = null;

    if (nextOwnerId) {
      try {
        if (requireAuthenticatedOwnerId() === nextOwnerId) {
          void resyncNotifications();
        }
      } catch {
        // Signed-out state intentionally has no notification schedule.
      }
    }
  }
}
