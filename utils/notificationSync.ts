import { scheduleAllNotifications } from "@/engine/notifications/notificationEngine";
import { getAccounts } from "@/services/accountService";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  type AuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { getNotificationsEnabled } from "@/storage/notificationConfig";
import * as Notifications from "expo-notifications";

let isRunning = false;
let pendingOwnerContext: AuthenticatedOwnerContext | null = null;

export async function resyncNotifications(): Promise<void> {
  let ownerContext: AuthenticatedOwnerContext;

  try {
    ownerContext = captureAuthenticatedOwnerContext();
  } catch {
    return;
  }

  if (isRunning) {
    pendingOwnerContext = ownerContext;
    return;
  }

  isRunning = true;

  try {
    if (!getNotificationsEnabled()) return;

    const accounts = await getAccounts();
    assertAuthenticatedOwnerContext(ownerContext);

    await scheduleAllNotifications(accounts);
    assertAuthenticatedOwnerContext(ownerContext);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "AUTHENTICATED_OWNER_CHANGED"
    ) {
      // A stale owner may have completed scheduling after the auth boundary
      // changed. Remove that schedule, then process the latest owner's request.
      await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
      try {
        pendingOwnerContext = captureAuthenticatedOwnerContext();
      } catch {
        pendingOwnerContext = null;
      }
    } else {
      console.warn("Notification resync failed:", error);
    }
  } finally {
    isRunning = false;

    const nextOwnerContext = pendingOwnerContext;
    pendingOwnerContext = null;

    if (nextOwnerContext) {
      try {
        assertAuthenticatedOwnerContext(nextOwnerContext);
        void resyncNotifications();
      } catch {
        // Signed-out state intentionally has no notification schedule.
      }
    }
  }
}
