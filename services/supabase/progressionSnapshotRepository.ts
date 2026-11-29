import type { PlayerTag } from "@/types/identity";
import type { Json, Tables } from "@/types/supabase";
import type { ClashOneSupabaseClient } from "./supabaseClient";

export type ProgressionSnapshot = Tables<"progression_snapshots">;

export interface SaveProgressionSnapshotInput {
  playerTag: PlayerTag;
  state: Json;
  stateSchemaVersion: number;
  /** null means create-only; a number means update only that revision. */
  expectedRevision: number | null;
  clientUpdatedAt?: string | null;
}

type SnapshotWrite = Pick<
  ProgressionSnapshot,
  "player_tag" | "state" | "state_schema_version" | "client_updated_at"
>;

export interface SnapshotGatewayResult {
  data: ProgressionSnapshot | null;
  error: { code?: string; message: string } | null;
}

/**
 * Narrow persistence port keeps revision/conflict policy independent of
 * PostgREST and makes the concurrency contract testable without mocking SQL.
 */
export interface ProgressionSnapshotGateway {
  insert(record: SnapshotWrite): Promise<SnapshotGatewayResult>;
  update(
    record: SnapshotWrite,
    expectedRevision: number,
  ): Promise<SnapshotGatewayResult>;
  find(playerTag: PlayerTag): Promise<SnapshotGatewayResult>;
}

export class ProgressionSnapshotConflictError extends Error {
  readonly code = "PROGRESSION_SNAPSHOT_CONFLICT";

  constructor(
    readonly expectedRevision: number | null,
    readonly currentRevision: number | null,
  ) {
    super("The cloud progression changed since this device last read it.");
    this.name = "ProgressionSnapshotConflictError";
  }
}

/**
 * Performs create-only or compare-and-swap writes. A stale device never
 * silently replaces a newer cloud snapshot.
 */
export async function saveProgressionSnapshotWithRevision(
  gateway: ProgressionSnapshotGateway,
  input: SaveProgressionSnapshotInput,
): Promise<ProgressionSnapshot> {
  const record: SnapshotWrite = {
    player_tag: input.playerTag,
    state: input.state,
    state_schema_version: input.stateSchemaVersion,
    client_updated_at: input.clientUpdatedAt ?? null,
  };

  if (input.expectedRevision === null) {
    const inserted = await gateway.insert(record);
    if (inserted.data && !inserted.error) return inserted.data;

    // A duplicate means another device/account already created this village.
    // Resolve its current revision so the caller can offer an explicit choice.
    if (inserted.error?.code !== "23505") {
      throw inserted.error ?? new Error("PROGRESSION_SNAPSHOT_INSERT_FAILED");
    }
  } else {
    const updated = await gateway.update(record, input.expectedRevision);
    if (updated.error) throw updated.error;
    if (updated.data) return updated.data;
  }

  const current = await gateway.find(input.playerTag);
  if (current.error) throw current.error;

  throw new ProgressionSnapshotConflictError(
    input.expectedRevision,
    current.data?.revision ?? null,
  );
}

/**
 * The owner ID is intentionally omitted. PostgreSQL derives it from the
 * Clerk JWT and RLS enforces ownership. Revision is never client-controlled.
 */
export async function saveProgressionSnapshot(
  client: ClashOneSupabaseClient,
  input: SaveProgressionSnapshotInput,
): Promise<ProgressionSnapshot> {
  const gateway: ProgressionSnapshotGateway = {
    insert: async (record) => {
      const { data, error } = await client
        .from("progression_snapshots")
        .insert(record)
        .select("*")
        .single();
      return { data, error };
    },
    update: async (record, expectedRevision) => {
      const { data, error } = await client
        .from("progression_snapshots")
        .update(record)
        .eq("player_tag", record.player_tag)
        .eq("revision", expectedRevision)
        .select("*")
        .maybeSingle();
      return { data, error };
    },
    find: async (playerTag) => {
      const { data, error } = await client
        .from("progression_snapshots")
        .select("*")
        .eq("player_tag", playerTag)
        .maybeSingle();
      return { data, error };
    },
  };

  return saveProgressionSnapshotWithRevision(gateway, input);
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
