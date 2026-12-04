import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  getOwnerProgressionBackup,
  saveOwnerProgressionBackup,
  OwnerProgressionBackupConflictError,
} from "@/services/supabase/ownerProgressionBackupRepository";

const state = {
  format: "clash-one.owner-progression" as const,
  accounts: [],
};
const row = {
  owner_user_id: "owner-from-jwt",
  state_schema_version: 1,
  revision: 6,
  state,
  client_updated_at: null,
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-04T00:00:00.000Z",
};

describe("ownerProgressionBackupRepository", () => {
  it("creates an owner backup without accepting owner ID or revision from the client", async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: { ...row, revision: 1 }, error: null });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const insert = jest.fn().mockReturnValue({ select });
    const client = { from: jest.fn().mockReturnValue({ insert }) } as unknown as ClashOneSupabaseClient;

    await expect(saveOwnerProgressionBackup(client, {
      state,
      stateSchemaVersion: 1,
      expectedRevision: null,
    })).resolves.toMatchObject({ revision: 1 });

    expect(insert).toHaveBeenCalledWith({
      state,
      state_schema_version: 1,
      client_updated_at: null,
    });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("owner_user_id");
    expect(insert.mock.calls[0][0]).not.toHaveProperty("revision");
  });

  it("updates only the exact owner revision", async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: row, error: null });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const eq = jest.fn().mockReturnValue({ select });
    const update = jest.fn().mockReturnValue({ eq });
    const client = { from: jest.fn().mockReturnValue({ update }) } as unknown as ClashOneSupabaseClient;

    await expect(saveOwnerProgressionBackup(client, {
      state,
      stateSchemaVersion: 1,
      expectedRevision: 5,
    })).resolves.toMatchObject({ revision: 6 });

    expect(eq).toHaveBeenCalledWith("revision", 5);
  });

  it("reports the observed owner revision when a create-only race occurs", async () => {
    const insertMaybeSingle = jest.fn().mockResolvedValue({
      data: null,
      error: { code: "23505", message: "duplicate" },
    });
    const insertSelect = jest.fn().mockReturnValue({ maybeSingle: insertMaybeSingle });
    const insert = jest.fn().mockReturnValue({ select: insertSelect });
    const getMaybeSingle = jest.fn().mockResolvedValue({ data: row, error: null });
    const getSelect = jest.fn().mockReturnValue({ maybeSingle: getMaybeSingle });
    const client = {
      from: jest.fn()
        .mockReturnValueOnce({ insert })
        .mockReturnValueOnce({ select: getSelect }),
    } as unknown as ClashOneSupabaseClient;

    await expect(saveOwnerProgressionBackup(client, {
      state,
      stateSchemaVersion: 1,
      expectedRevision: null,
    })).rejects.toEqual(expect.objectContaining<Partial<OwnerProgressionBackupConflictError>>({
      expectedRevision: null,
      currentRevision: 6,
      code: "OWNER_PROGRESSION_BACKUP_CONFLICT",
    }));
  });
});
