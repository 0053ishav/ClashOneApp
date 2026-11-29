import { toPlayerTag } from "@/types/identity";
import {
  ProgressionSnapshotConflictError,
  saveProgressionSnapshotWithRevision,
  type ProgressionSnapshot,
  type ProgressionSnapshotGateway,
} from "./progressionSnapshotRepository";

const playerTag = toPlayerTag("#ABC123");

function snapshot(revision: number): ProgressionSnapshot {
  return {
    client_updated_at: null,
    created_at: "2026-11-29T00:00:00.000Z",
    owner_user_id: "user_clerk_123",
    player_tag: playerTag,
    revision,
    state: { upgrades: [] },
    state_schema_version: 1,
    updated_at: "2026-11-29T00:00:00.000Z",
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

const input = {
  playerTag,
  state: { upgrades: [] },
  stateSchemaVersion: 1,
  clientUpdatedAt: null,
};

describe("saveProgressionSnapshotWithRevision", () => {
  it("creates a snapshot only when no cloud revision was previously read", async () => {
    const insert = jest.fn(async () => ({ data: snapshot(1), error: null }));
    const update = jest.fn(async () => ({ data: null, error: null }));
    const gateway = createGateway({ insert, update });

    const result = await saveProgressionSnapshotWithRevision(gateway, {
      ...input,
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
        ...input,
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

  it("rejects a stale update instead of replacing the newer snapshot", async () => {
    const update = jest.fn(async () => ({ data: null, error: null }));
    const gateway = createGateway({
      update,
      find: async () => ({ data: snapshot(5), error: null }),
    });

    await expect(
      saveProgressionSnapshotWithRevision(gateway, {
        ...input,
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
      expect.objectContaining({ player_tag: playerTag }),
      3,
    );
  });

  it("returns the server revision after a successful compare-and-swap", async () => {
    const gateway = createGateway({
      update: async () => ({ data: snapshot(6), error: null }),
    });

    const result = await saveProgressionSnapshotWithRevision(gateway, {
      ...input,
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
        ...input,
        expectedRevision: null,
      }),
    ).rejects.toEqual(failure);
  });
});
