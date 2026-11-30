import type { PlayerTag } from "@/types/identity";
import type { Tables, TablesInsert } from "@/types/supabase";
import type { ClashOneSupabaseClient } from "./supabaseClient";

export type PlayerAccount = Tables<"player_accounts">;

export interface CreatePlayerAccountInput {
  playerTag: PlayerTag;
  accountName?: string;
  displayColor?: string;
}

/**
 * Account ownership is derived by the database from the Clerk JWT.
 * Callers must never pass owner_user_id.
 */
export async function listPlayerAccounts(
  client: ClashOneSupabaseClient,
): Promise<PlayerAccount[]> {
  const { data, error } = await client
    .from("player_accounts")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) throw error;
  return data;
}

export async function createPlayerAccount(
  client: ClashOneSupabaseClient,
  input: CreatePlayerAccountInput,
): Promise<PlayerAccount> {
  const insert: TablesInsert<"player_accounts"> = {
    player_tag: input.playerTag,
    ...(input.accountName !== undefined
      ? { account_name: input.accountName }
      : {}),
    ...(input.displayColor !== undefined
      ? { display_color: input.displayColor }
      : {}),
  };

  const { data, error } = await client
    .from("player_accounts")
    .insert(insert)
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function deletePlayerAccount(
  client: ClashOneSupabaseClient,
  playerTag: PlayerTag,
): Promise<void> {
  const { error } = await client
    .from("player_accounts")
    .delete()
    .eq("player_tag", playerTag);

  if (error) throw error;
}
