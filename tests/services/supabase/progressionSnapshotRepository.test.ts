import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { saveProgressionSnapshot } from "@/services/supabase/progressionSnapshotRepository";

const playerTag = "#ABC123" as PlayerTag;

describe("progressionSnapshotRepository", () => {
  it("lets PostgreSQL assign ownership and manage the revision", async () => {
    const snapshot = {
      owner_user_id: "user_from_jwt",
      player_tag: playerTag,
      revision: 2,
      state: { buildings: [] },
      state_schema_version: 1,
      client_updated_at: null,
      created_at: "2026-11-28T00:00:00.000Z",
      updated_at: "2026-11-28T00:00:00.000Z",
    };
    const single = jest.fn().mockResolvedValue({ data: snapshot, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const upsert = jest.fn().mockReturnValue({ select });
    const client = {
      from: jest.fn().mockReturnValue({ upsert }),
    } as unknown as ClashOneSupabaseClient;

    await expect(
      saveProgressionSnapshot(client, {
        playerTag,
        state: { buildings: [] },
        stateSchemaVersion: 1,
      }),
    ).resolves.toEqual(snapshot);

    expect(upsert).toHaveBeenCalledWith(
      {
        player_tag: playerTag,
        state: { buildings: [] },
        state_schema_version: 1,
        client_updated_at: null,
      },
      { onConflict: "owner_user_id,player_tag" },
    );
    expect(upsert.mock.calls[0][0]).not.toHaveProperty("owner_user_id");
    expect(upsert.mock.calls[0][0]).not.toHaveProperty("revision");
  });
});
