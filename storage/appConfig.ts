import { storage } from "@/storage/mmkv";
import { STORAGE_KEYS } from "./keys";

export function isOnboardingComplete(): boolean {
  return storage.getBoolean(STORAGE_KEYS.ONBOARDING_KEY) ?? false;
}

export function setOnboardingComplete(): void {
  storage.set(STORAGE_KEYS.ONBOARDING_KEY, true);
}

export function setOnboardingIncomplete(): void {
  storage.set(STORAGE_KEYS.ONBOARDING_KEY, false);
}
