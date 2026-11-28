import type { PlayerTag } from "@/types/identity";
import type { Json, Tables } from "@/types/supabase";
import type { ClashOneSupabaseClient } from "./supabaseClient";

export type ProgressionSnapshot = Tables<"progression_snapshots">;

export interface SaveProgressionSnapshotInput {
  playerTag: PlayerTag;
  state: Json;
  stateSchemaVersion: number;
  clientUpdatedAt?: string | null;
}

export async function getProgressionSnapshot(
  client: ClashOneSupabaseClient,
  playerTag: PlayerTag,
): Promise<ProgressionSnapshot | null> {
  const { data, error } = await client
    .from("progression_snapshots")
    .select("*")
    .eq("player_tag", playerTag)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * The owner ID and revision are intentionally omitted. PostgreSQL derives
 * ownership from the Clerk JWT and manages revision increments via trigger.
 */
export async function saveProgressionSnapshot(
  client: ClashOneSupabaseClient,
  input: SaveProgressionSnapshotInput,
): Promise<ProgressionSnapshot> {
  const { data, error } = await client
    .from("progression_snapshots")
    .upsert(
      {
        player_tag: input.playerTag,
        state: input.state,
        state_schema_version: input.stateSchemaVersion,
        client_updated_at: input.clientUpdatedAt ?? null,
      },
      { onConflict: "owner_user_id,player_tag" },
    )
    .select("*")
    .single();

  if (error) throw error;
  return data;
}
