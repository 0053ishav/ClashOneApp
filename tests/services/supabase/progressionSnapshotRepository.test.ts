import type { PlayerTag } from "@/types/identity";
import { toPlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  ProgressionSnapshotConflictError,
  saveProgressionSnapshot,
  saveProgressionSnapshotWithRevision,
  type ProgressionSnapshot,
  type ProgressionSnapshotGateway,
} from "@/services/supabase/progressionSnapshotRepository";

const playerTag = "#ABC123" as PlayerTag;
const brandedPlayerTag = toPlayerTag(playerTag);

function snapshot(revision: number): ProgressionSnapshot {
  return {
    owner_user_id: "user_from_jwt",
    player_tag: brandedPlayerTag,
    revision,
    state: { buildings: [] },
    state_schema_version: 1,
    client_updated_at: null,
    created_at: "2026-11-28T00:00:00.000Z",
    updated_at: "2026-11-28T00:00:00.000Z",
  };
}

function createGateway(
  overrides: Partial<ProgressionSnapshotGateway> = {},
): ProgressionSnapshotGateway {
  return {
    insert: async () => ({ data: snapshot(1), error: null }),
    update: async () => ({ data: snapshot(2), error: null }),
    find: async () => ({ data: snapshot(1), error: null }),
    ...overrides,
  };
}

describe("progressionSnapshotRepository", () => {
  it("creates a snapshot without allowing the client to assign ownership or revision", async () => {
    const created = snapshot(1);
    const single = jest.fn().mockResolvedValue({ data: created, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    const client = {
      from: jest.fn().mockReturnValue({ insert }),
    } as unknown as ClashOneSupabaseClient;

    await expect(
      saveProgressionSnapshot(client, {
        playerTag: brandedPlayerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
        expectedRevision: null,
      }),
    ).resolves.toEqual(created);

    expect(insert).toHaveBeenCalledWith({
      player_tag: brandedPlayerTag,
      state: { buildings: [] },
      state_schema_version: 1,
      client_updated_at: null,
    });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("owner_user_id");
    expect(insert.mock.calls[0][0]).not.toHaveProperty("revision");
  });

  it("uses create-only semantics when no cloud revision has been read", async () => {
    const insert = jest.fn(async () => ({ data: snapshot(1), error: null }));
    const update = jest.fn(async () => ({ data: null, error: null }));
    const gateway = createGateway({ insert, update });

    const result = await saveProgressionSnapshotWithRevision(gateway, {
      playerTag: brandedPlayerTag,
      state: { buildings: [] },
      stateSchemaVersion: 1,
      expectedRevision: null,
    });

    expect(result.revision).toBe(1);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });

  it("surfaces the current revision when a create races another device", async () => {
    const gateway = createGateway({
      insert: async () => ({
        data: null,
        error: { code: "23505", message: "duplicate key" },
      }),
      find: async () => ({ data: snapshot(4), error: null }),
    });

    await expect(
      saveProgressionSnapshotWithRevision(gateway, {
        playerTag: brandedPlayerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
        expectedRevision: null,
      }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<ProgressionSnapshotConflictError>>({
        code: "PROGRESSION_SNAPSHOT_CONFLICT",
        expectedRevision: null,
        currentRevision: 4,
      }),
    );
  });

  it("rejects stale updates instead of replacing newer cloud state", async () => {
    const update = jest.fn(async () => ({ data: null, error: null }));
    const gateway = createGateway({
      update,
      find: async () => ({ data: snapshot(5), error: null }),
    });

    await expect(
      saveProgressionSnapshotWithRevision(gateway, {
        playerTag: brandedPlayerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
        expectedRevision: 3,
      }),
    ).rejects.toEqual(
      expect.objectContaining<Partial<ProgressionSnapshotConflictError>>({
        code: "PROGRESSION_SNAPSHOT_CONFLICT",
        expectedRevision: 3,
        currentRevision: 5,
      }),
    );
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ player_tag: brandedPlayerTag }),
      3,
    );
  });

  it("returns the server revision after a successful compare-and-swap", async () => {
    const gateway = createGateway({
      update: async () => ({ data: snapshot(6), error: null }),
    });

    const result = await saveProgressionSnapshotWithRevision(gateway, {
      playerTag: brandedPlayerTag,
      state: { buildings: [] },
      stateSchemaVersion: 1,
      expectedRevision: 5,
    });

    expect(result.revision).toBe(6);
  });

  it("propagates non-conflict persistence errors", async () => {
    const failure = { code: "42501", message: "row-level security denied" };
    const gateway = createGateway({
      insert: async () => ({ data: null, error: failure }),
    });

    await expect(
      saveProgressionSnapshotWithRevision(gateway, {
        playerTag: brandedPlayerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
        expectedRevision: null,
      }),
    ).rejects.toEqual(failure);
  });
});
