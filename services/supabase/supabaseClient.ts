import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export type ClerkAccessTokenGetter = () => Promise<string | null>;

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
