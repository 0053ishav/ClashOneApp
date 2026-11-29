import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { saveProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";

const playerTag = "#ABC123" as PlayerTag;

describe("progressionSnapshotRepository", () => {
  it("creates a snapshot without allowing the client to assign ownership or revision", async () => {
    const snapshot = {
      owner_user_id: "user_from_jwt",
      player_tag: playerTag,
      revision: 1,
      state: { buildings: [] },
      state_schema_version: 1,
      client_updated_at: null,
      created_at: "2026-11-28T00:00:00.000Z",
      updated_at: "2026-11-28T00:00:00.000Z",
    };
    const single = jest.fn().mockResolvedValue({ data: snapshot, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    const client = {
      from: jest.fn().mockReturnValue({ insert }),
    } as unknown as ClashOneSupabaseClient;

    await expect(
      saveProgressionSnapshot(client, {
        playerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
        expectedRevision: null,
      }),
    ).resolves.toEqual(snapshot);

    expect(insert).toHaveBeenCalledWith({
      player_tag: playerTag,
      state: { buildings: [] },
      state_schema_version: 1,
      client_updated_at: null,
    });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("owner_user_id");
    expect(insert.mock.calls[0][0]).not.toHaveProperty("revision");
  });
});
