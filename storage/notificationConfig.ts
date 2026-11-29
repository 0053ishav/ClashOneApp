import { storage } from "@/storage/mmkv";
import { STORAGE_KEYS } from "./keys";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";


const getNotificationsKey = () => `${STORAGE_KEYS.NOTIFICATION_KEY}_${requireAuthenticatedOwnerId()}`;

export function getNotificationsEnabled(): boolean {
  const value = storage.getBoolean(getNotificationsKey());
  return value ?? true;
}

export function setNotificationsEnabled(enabled: boolean) {
  storage.set(getNotificationsKey(), enabled);
}


export const GROUP_WINDOW_MS = 2 * 60 * 1000; // 2 min grouping

export const MAX_GROUP_BODY_LINES = 5;

export const ENABLE_GROUPING = false;

// future-ready (don’t use yet, but keep)
export const PRE_ALERT_MINUTES = 10;
export const IDLE_ALERT_HOURS = 2;  