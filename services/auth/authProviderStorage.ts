import { STORAGE_KEYS } from "@/storage/keys";
import { storage } from "@/storage/mmkv";

/**
 * The provider used for the most recent successful authentication on this
 * device. Clerk's User resource exposes linked external accounts, not a
 * reliable per-session "provider used" field, so record the completed flow.
 */
export type AuthProvider = "email_password" | "google" | "discord";

type AuthProviderMap = Record<string, AuthProvider>;

let pendingAuthProvider: AuthProvider | null = null;

/** Retain the provider across route unmounts while Clerk activates a session. */
export function setPendingAuthProvider(provider: AuthProvider): void {
  pendingAuthProvider = provider;
}

/** Read and clear the provider once the authenticated owner is installed. */
export function consumePendingAuthProvider(): AuthProvider | null {
  const provider = pendingAuthProvider;
  pendingAuthProvider = null;
  return provider;
}

/** Clear a provider when an authentication attempt is abandoned or signed out. */
export function clearPendingAuthProvider(): void {
  pendingAuthProvider = null;
}

function isAuthProvider(value: unknown): value is AuthProvider {
  return value === "email_password" || value === "google" || value === "discord";
}

function readProviderMap(): AuthProviderMap {
  const raw = storage.getString(STORAGE_KEYS.AUTH_PROVIDERS_BY_USER);
  if (!raw) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const providers: AuthProviderMap = {};
    for (const [userId, provider] of Object.entries(parsed as Record<string, unknown>)) {
      if (userId.trim().length > 0 && isAuthProvider(provider)) {
        providers[userId] = provider;
      }
    }
    return providers;
  } catch {
    return {};
  }
}

export function recordAuthProvider(userId: string, provider: AuthProvider): void {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) return;

  const providers = readProviderMap();
  storage.set(
    STORAGE_KEYS.AUTH_PROVIDERS_BY_USER,
    JSON.stringify({ ...providers, [normalizedUserId]: provider }),
  );
}

export function getAuthProvider(userId: string | null | undefined): AuthProvider | null {
  if (!userId) return null;
  return readProviderMap()[userId] ?? null;
}

export function getAuthProviderLabel(provider: AuthProvider | null): string {
  switch (provider) {
    case "email_password":
      return "Email & password";
    case "google":
      return "Google";
    case "discord":
      return "Discord";
    default:
      return "Login method not recorded";
  }
}
