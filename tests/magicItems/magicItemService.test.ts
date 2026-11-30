jest.mock("@/storage/mmkv", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));

jest.mock("@/db/database", () => ({
  getDB: jest.fn(),
}));

jest.mock("@/db/initDatabase", () => ({
  initDatabase: jest.fn().mockResolvedValue(undefined),
}));

import { getDB } from "@/db/database";
import { clearAuthenticatedOwnerId, setAuthenticatedOwnerId } from "@/services/authenticatedOwnerContext";
import {
  addMagicItem,
  clearActiveMagicEffects,
  replaceActiveMagicEffects,
  recordMagicItemActivation,
  consumeMagicItemQuantity,
  getActiveMagicEffects,
  getMagicItemInventory,
  getMagicItemQuantity,
  getMagicItemUsageCount,
  removeExpiredMagicEffects,
  recordMagicItemUsageEvent,
  setMagicItemQuantity,
} from "@/services/magicItemService";

type MockDb = {
  getAllAsync: jest.Mock;
  getFirstAsync: jest.Mock;
  runAsync: jest.Mock;
  execAsync: jest.Mock;
};

describe("magicItemService", () => {
  let db: MockDb;

  beforeEach(() => {
    clearAuthenticatedOwnerId();
    setAuthenticatedOwnerId("user_test");
    jest.clearAllMocks();
    db = {
      getAllAsync: jest.fn(),
      getFirstAsync: jest.fn(),
      runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
      execAsync: jest.fn().mockResolvedValue(undefined),
    };
    (getDB as jest.Mock).mockResolvedValue(db);
  });

  it("reads inventory scoped to the requested account", async () => {
    db.getAllAsync.mockResolvedValue([
      { item_id: "builder-potion", quantity: 2 },
    ]);

    await expect(getMagicItemInventory("#ACCOUNT")).resolves.toEqual([
      { itemId: "builder-potion", quantity: 2 },
    ]);
    expect(db.getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ?"),
      ["user_test", "#ACCOUNT"],
    );
  });

  it("rejects invalid quantities before writing", async () => {
    await expect(
      setMagicItemQuantity({
        accountTag: "#ACCOUNT",
        itemId: "builder-potion",
        quantity: -1,
      }),
    ).rejects.toThrow("INVALID_MAGIC_ITEM_QUANTITY");
    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it("upserts a quantity for the specified account", async () => {
    await setMagicItemQuantity({
      accountTag: "#ACCOUNT",
      itemId: "builder-potion",
      quantity: 3,
    });

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("ON CONFLICT(owner_user_id, account_player_tag, item_id)"),
      ["user_test", "#ACCOUNT", "builder-potion", 3],
    );
  });

  it("adds inventory with one atomic upsert", async () => {
    db.getFirstAsync.mockResolvedValue({ quantity: 6 });

    await expect(addMagicItem("#ACCOUNT", "builder-potion", 2)).resolves.toBe(6);

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("magic_item_inventory.quantity + excluded.quantity"),
      ["user_test", "#ACCOUNT", "builder-potion", 2],
    );
    expect(db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ?"),
      ["user_test", "#ACCOUNT", "builder-potion"],
    );
  });

  it("reads one item's quantity for the requested account", async () => {
    db.getFirstAsync.mockResolvedValue({ quantity: 3 });

    await expect(getMagicItemQuantity("#ACCOUNT", "builder-potion")).resolves.toBe(3);
    expect(db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ?"),
      ["user_test", "#ACCOUNT", "builder-potion"],
    );
  });

  it("records an activation and effect without reading or changing inventory", async () => {
    db.getFirstAsync.mockResolvedValueOnce(null);
    await recordMagicItemActivation({
      accountTag: "#ACCOUNT", itemId: "builder-potion",
      effect: { id: "effect-1", itemId: "builder-potion", startedAt: 100, expiresAt: 3_600_100, village: "home" },
    });
    expect(db.execAsync).toHaveBeenNthCalledWith(1, "BEGIN TRANSACTION");
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO active_magic_effects"),
      ["user_test", "effect-1", "#ACCOUNT", "builder-potion", 100, 3_600_100, "home"],
    );
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO magic_item_usage_events"),
      ["user_test", "#ACCOUNT", "builder-potion", "potion", 1, 100, "manual"],
    );
    expect(db.runAsync).not.toHaveBeenCalledWith(expect.stringContaining("magic_item_inventory"), expect.anything());
    expect(db.getFirstAsync).toHaveBeenCalledTimes(1);
    expect(db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("active_magic_effects"),
      ["user_test", "#ACCOUNT", "builder-potion", "home", 100],
    );
    expect(db.execAsync).toHaveBeenLastCalledWith("COMMIT");
  });

  it("records multiple activations and queues their duration after the current effect", async () => {
    db.getFirstAsync.mockResolvedValueOnce({ expires_at: 3_600_100 });
    await recordMagicItemActivation({
      accountTag: "#ACCOUNT", itemId: "builder-potion", quantity: 3,
      effect: { id: "effect-stack", itemId: "builder-potion", startedAt: 1_000, expiresAt: 10_801_000, village: "home" },
    });
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO active_magic_effects"),
      ["user_test", "effect-stack", "#ACCOUNT", "builder-potion", 3_600_100, 14_400_100, "home"],
    );
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO magic_item_usage_events"),
      ["user_test", "#ACCOUNT", "builder-potion", "potion", 3, 1_000, "manual"],
    );
    expect(db.runAsync).not.toHaveBeenCalledWith(expect.stringContaining("magic_item_inventory"), expect.anything());
    expect(db.execAsync).toHaveBeenLastCalledWith("COMMIT");
  });

  it("records activation regardless of tracked stock or requested quantity", async () => {
    db.getFirstAsync.mockResolvedValueOnce(null);
    await expect(recordMagicItemActivation({
      accountTag: "#ACCOUNT", itemId: "builder-potion", quantity: 5,
      effect: { id: "effect-untracked", itemId: "builder-potion", startedAt: 200, expiresAt: 3_600_200 },
    })).resolves.toBeUndefined();
    expect(db.runAsync).not.toHaveBeenCalledWith(expect.stringContaining("magic_item_inventory"), expect.anything());
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO magic_item_usage_events"),
      ["user_test", "#ACCOUNT", "builder-potion", "potion", 5, 200, "manual"],
    );
    expect(db.execAsync).toHaveBeenLastCalledWith("COMMIT");
  });

  it("rejects effects for a different item", async () => {
    await expect(
      recordMagicItemActivation({
        accountTag: "#ACCOUNT",
        itemId: "builder-potion",
        effect: {
          id: "effect-1",
          itemId: "research-potion",
          startedAt: 100,
        },
      }),
    ).rejects.toThrow("MAGIC_ITEM_EFFECT_ITEM_MISMATCH");
    expect(db.execAsync).not.toHaveBeenCalled();
  });

  it("consumes a requested quantity atomically", async () => {
    await expect(
      consumeMagicItemQuantity("#ACCOUNT", "builder-potion", 2),
    ).resolves.toBe(true);

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("quantity >= ?"),
      [2, "user_test", "#ACCOUNT", "builder-potion", 2],
    );
    expect(db.execAsync).toHaveBeenLastCalledWith("COMMIT");
  });

  it.each([
    ["builder-potion", "potion"],
    ["builder-bite", "snack"],
    ["book-of-building", "book"],
    ["hammer-of-building", "hammer"],
  ] as const)("records the registry category for %s", async (itemId, itemType) => {
    await recordMagicItemUsageEvent(db as never, {
      accountTag: "#ACCOUNT",
      itemId,
      quantity: 1,
      usedAt: 500,
    });

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO magic_item_usage_events"),
      ["user_test", "#ACCOUNT", itemId, itemType, 1, 500, "manual"],
    );
  });

  it("records the normalized category when consuming a non-effect Magic Item", async () => {
    await expect(
      consumeMagicItemQuantity("#ACCOUNT", "book-of-building", 1),
    ).resolves.toBe(true);

    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO magic_item_usage_events"),
      ["user_test", "#ACCOUNT", "book-of-building", "book", 1, expect.any(Number), "manual"],
    );
    expect(db.execAsync).toHaveBeenLastCalledWith("COMMIT");
  });

  it("returns false and rolls back when quantity is insufficient", async () => {
    db.runAsync.mockResolvedValueOnce({ changes: 0 });

    await expect(
      consumeMagicItemQuantity("#ACCOUNT", "builder-potion", 2),
    ).resolves.toBe(false);

    expect(db.execAsync).toHaveBeenCalledWith("ROLLBACK");
    expect(db.execAsync).not.toHaveBeenCalledWith("COMMIT");
  });

  it("ignores runtime owner arguments and always scopes reads to the Clerk owner", async () => {
    const readWithUnexpectedOwner = getMagicItemQuantity as unknown as (
      accountTag: string,
      itemId: string,
      unexpectedOwner: string,
    ) => Promise<number>;

    await readWithUnexpectedOwner("#ACCOUNT", "builder-potion", "user_other");

    expect(db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ?"),
      ["user_test", "#ACCOUNT", "builder-potion"],
    );
  });

  it("returns lifetime manual usage for one account", async () => {
    db.getFirstAsync.mockResolvedValue({ total: 28 });

    await expect(getMagicItemUsageCount("#ACCOUNT")).resolves.toBe(28);
    expect(db.getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ? AND source = 'manual'"),
      ["user_test", "#ACCOUNT"],
    );
  });

  it("reads active effects scoped to one account", async () => {
    db.getAllAsync.mockResolvedValue([
      {
        id: "effect-1",
        item_id: "builder-bite",
        started_at: 100,
        expires_at: 200,
        village: "home",
      },
    ]);

    await expect(getActiveMagicEffects("#ACCOUNT")).resolves.toEqual([
      {
        id: "effect-1",
        itemId: "builder-bite",
        startedAt: 100,
        expiresAt: 200,
        village: "home",
      },
    ]);
    expect(db.getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE owner_user_id = ? AND account_player_tag = ?"),
      ["user_test", "#ACCOUNT"],
    );
  });

  it("removes expired effects for the requested account", async () => {
    db.runAsync.mockResolvedValue({ changes: 2 });

    await expect(removeExpiredMagicEffects("#ACCOUNT", 500)).resolves.toBe(2);
    expect(db.runAsync).toHaveBeenCalledWith(
      expect.stringContaining("expires_at <= ?"),
      ["user_test", "#ACCOUNT", 500],
    );
  });
  it("clears only the requested account's simulated effects", async () => {
    await clearActiveMagicEffects("#ACCOUNT");
    expect(db.runAsync).toHaveBeenCalledWith(
      "DELETE FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?",
      ["user_test", "#ACCOUNT"],
    );
  });

  it("replaces imported effects in the existing active_magic_effects table", async () => {
    const effects = [{
      id: "imported:builder-potion:1700000000000",
      itemId: "builder-potion",
      startedAt: 1_700_000_000_000,
      expiresAt: 1_700_003_600_000,
      village: "home" as const,
    }];

    await replaceActiveMagicEffects("#ACCOUNT", effects);

    expect(db.runAsync).toHaveBeenNthCalledWith(
      1,
      "DELETE FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?",
      ["user_test", "#ACCOUNT"],
    );
    expect(db.runAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("INSERT INTO active_magic_effects"),
      [
        "user_test",
        "imported:builder-potion:1700000000000",
        "#ACCOUNT",
        "builder-potion",
        1_700_000_000_000,
        1_700_003_600_000,
        "home",
      ],
    );
    expect(db.execAsync).toHaveBeenNthCalledWith(1, "BEGIN TRANSACTION");
    expect(db.execAsync).toHaveBeenNthCalledWith(2, "COMMIT");
  });

  it("rejects invalid imported effect expiry before writing", async () => {
    await expect(replaceActiveMagicEffects("#ACCOUNT", [{
      id: "imported:builder-potion",
      itemId: "builder-potion",
      startedAt: 100,
      expiresAt: 100,
    }])).rejects.toThrow("INVALID_MAGIC_ITEM_EFFECT_EXPIRES_AT");
    expect(db.runAsync).not.toHaveBeenCalled();
  });

});
