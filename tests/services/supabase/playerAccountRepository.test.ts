import type { PlayerTag } from "@/types/identity";
import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import { createPlayerAccount, listPlayerAccounts } from "@/services/supabase/playerAccountRepository";

const playerTag = "#ABC123" as PlayerTag;

describe("playerAccountRepository", () => {
  it("creates an account without accepting or sending an owner ID", async () => {
    const account = {
      owner_user_id: "user_from_jwt",
      player_tag: playerTag,
      account_name: "Main",
      display_color: "#ffffff",
      created_at: "2026-11-28T00:00:00.000Z",
      updated_at: "2026-11-28T00:00:00.000Z",
    };
    const single = jest.fn().mockResolvedValue({ data: account, error: null });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    const client = {
      from: jest.fn().mockReturnValue({ insert }),
    } as unknown as ClashOneSupabaseClient;

    await expect(
      createPlayerAccount(client, {
        playerTag,
        accountName: "Main",
      }),
    ).resolves.toEqual(account);

    expect(insert).toHaveBeenCalledWith({
      player_tag: playerTag,
      account_name: "Main",
    });
    expect(insert.mock.calls[0][0]).not.toHaveProperty("owner_user_id");
  });

  it("returns only rows visible through the authenticated database session", async () => {
    const rows = [{ player_tag: playerTag }];
    const order = jest.fn().mockResolvedValue({ data: rows, error: null });
    const select = jest.fn().mockReturnValue({ order });
    const client = {
      from: jest.fn().mockReturnValue({ select }),
    } as unknown as ClashOneSupabaseClient;

    await expect(listPlayerAccounts(client)).resolves.toEqual(rows);
    expect(client.from).toHaveBeenCalledWith("player_accounts");
    expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
  });
});
