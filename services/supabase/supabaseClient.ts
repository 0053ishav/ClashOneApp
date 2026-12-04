import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export type ClerkAccessTokenGetter = () => Promise<string | null>;


/**
 * Bind a Supabase client's token callback to the Clerk owner that created it.
 * A stale client must fail closed rather than sending local data with a newer
 * user's token after an account switch.
 */
export function createOwnerScopedClerkAccessTokenProvider(
  getToken: ClerkAccessTokenGetter,
  expectedOwnerId: string,
  getCurrentOwnerId: () => string,
): () => Promise<string | null> {
  return async () => {
    const token = await getToken();
    if (getCurrentOwnerId() !== expectedOwnerId) {
      throw new Error("AUTHENTICATED_OWNER_CHANGED");
    }
    return token ?? null;
  };
}

export interface SupabaseClientConfig {
  url: string;
  publishableKey: string;
}

export function createClerkAccessTokenProvider(
  getToken: ClerkAccessTokenGetter,
): () => Promise<string | null> {
  return async () => (await getToken()) ?? null;
}

/**
 * Creates a Supabase client authenticated by the current Clerk session.
 *
 * Supabase Auth is deliberately not used for session persistence: Clerk is
 * the sole identity provider and owns the session lifecycle.
 */
export function createClashOneSupabaseClient(
  config: SupabaseClientConfig,
  getToken: ClerkAccessTokenGetter,
) {
  const url = config.url.trim();
  const publishableKey = config.publishableKey.trim();

  if (!url || !publishableKey) {
    throw new Error("SUPABASE_CONFIGURATION_MISSING");
  }

  return createClient<Database>(url, publishableKey, {
    accessToken: createClerkAccessTokenProvider(getToken),
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export type ClashOneSupabaseClient = ReturnType<
  typeof createClashOneSupabaseClient
>;
