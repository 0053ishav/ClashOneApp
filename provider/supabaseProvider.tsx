import { ENV } from "@/config/env";
import { requireAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import {
  createClashOneSupabaseClient,
  type ClashOneSupabaseClient,
} from "@/services/supabase/supabaseClient";
import { useAuth } from "@clerk/expo";
import React, { createContext, useContext, useMemo } from "react";

const SupabaseContext = createContext<ClashOneSupabaseClient | null>(null);

export function SupabaseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { getToken, isLoaded, isSignedIn, userId } = useAuth();

  const client = useMemo(() => {
    if (
      !isLoaded ||
      !isSignedIn ||
      !userId ||
      !ENV.SUPABASE.URL ||
      !ENV.SUPABASE.PUBLISHABLE_KEY
    ) {
      return null;
    }

    return createClashOneSupabaseClient(
      {
        url: ENV.SUPABASE.URL,
        publishableKey: ENV.SUPABASE.PUBLISHABLE_KEY,
      },
      async () => {
        const token = await getToken();
        // A client created for one Clerk identity must never fetch a token for
        // a later identity after an account switch.
        if (requireAuthenticatedOwnerId() !== userId) {
          throw new Error("AUTHENTICATED_OWNER_CHANGED");
        }
        return token ?? null;
      },
    );
  }, [getToken, isLoaded, isSignedIn, userId]);

  return (
    <SupabaseContext.Provider value={client}>
      {children}
    </SupabaseContext.Provider>
  );
}

/**
 * Returns null while Clerk is restoring/signing out or when Supabase
 * environment variables have not been configured for this build.
 */
export function useOptionalSupabaseClient(): ClashOneSupabaseClient | null {
  return useContext(SupabaseContext);
}

/**
 * Use this hook only in screens/services that require a configured,
 * authenticated Supabase client.
 */
export function useSupabaseClient(): ClashOneSupabaseClient {
  const client = useOptionalSupabaseClient();

  if (!client) {
    throw new Error("SUPABASE_CLIENT_UNAVAILABLE");
  }

  return client;
}
