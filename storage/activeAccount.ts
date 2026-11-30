import { STORAGE_KEYS } from "@/storage/keys";
import { storage } from "@/storage/mmkv";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";


const getActiveAccountKey = () => `${STORAGE_KEYS.ACTIVE_KEY}_${requireAuthenticatedOwnerId()}`;

export function setActiveAccount(tag: string) {
  storage.set(getActiveAccountKey(), tag);
}

export function getActiveAccount() {
  return storage.getString(getActiveAccountKey());
}

/** Clear the active tag when no saved village remains. */
export function clearActiveAccount(): void {
  storage.remove(getActiveAccountKey());
}
