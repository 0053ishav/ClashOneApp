import type { Json, Tables } from "@/types/supabase";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import type { OwnerProgressionBackupStateV1 } from "@/services/sync/ownerProgressionBackupContract";

export type OwnerProgressionBackupRow = Tables<"owner_progression_backups">;

export interface SaveOwnerProgressionBackupInput {
  readonly state: OwnerProgressionBackupStateV1;
  readonly stateSchemaVersion: number;
  /** null means create-only; a number means update only that owner revision. */
  readonly expectedRevision: number | null;
  readonly clientUpdatedAt?: string | null;
}

export class OwnerProgressionBackupConflictError extends Error {
  readonly code = "OWNER_PROGRESSION_BACKUP_CONFLICT";

  constructor(
    readonly expectedRevision: number | null,
    readonly currentRevision: number | null,
  ) {
    super("The owner backup changed since this device last read it.");
    this.name = "OwnerProgressionBackupConflictError";
  }
}

export async function getOwnerProgressionBackup(
  client: ClashOneSupabaseClient,
): Promise<OwnerProgressionBackupRow | null> {
  const { data, error } = await client
    .from("owner_progression_backups")
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Create-only or owner-revision CAS. Never accepts an owner ID from callers. */
export async function saveOwnerProgressionBackup(
  client: ClashOneSupabaseClient,
  input: SaveOwnerProgressionBackupInput,
): Promise<OwnerProgressionBackupRow> {
  const payload = {
    state: JSON.parse(JSON.stringify(input.state)) as Json,
    state_schema_version: input.stateSchemaVersion,
    client_updated_at: input.clientUpdatedAt ?? null,
  };

  const result = input.expectedRevision === null
    ? await client.from("owner_progression_backups").insert(payload).select("*").maybeSingle()
    : await client.from("owner_progression_backups")
        .update(payload)
        .eq("revision", input.expectedRevision)
        .select("*")
        .maybeSingle();

  if (result.error && !(input.expectedRevision === null && result.error.code === "23505")) {
    throw result.error;
  }
  if (result.data) return result.data;

  const current = await getOwnerProgressionBackup(client);
  throw new OwnerProgressionBackupConflictError(
    input.expectedRevision,
    current?.revision ?? null,
  );
}
