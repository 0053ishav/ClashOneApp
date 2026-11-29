import { getDB } from "@/db/database";
import {
  assertAuthenticatedOwnerContext,
  captureAuthenticatedOwnerContext,
  type AuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { initDatabase } from "@/db/initDatabase";
import type * as SQLite from "expo-sqlite";
import { getMagicItem } from "@/config/magicItems";
import type {
  ActiveMagicEffect,
  MagicItemInventory,
} from "@/types/magicItem";


/**
 * Magic Item persistence must never assume the root layout has already run
 * migrations. Keep this boundary safe for every caller while sharing the same
 * database connection.
 */
async function getInitializedDB(
  ownerContext: AuthenticatedOwnerContext,
): Promise<SQLite.SQLiteDatabase> {
  await initDatabase();
  const db = await getDB();
  assertAuthenticatedOwnerContext(ownerContext);
  return db;
}

export type RecordMagicItemUsageInput = {
  accountTag: string;
  itemId: string;
  quantity: number;
  usedAt: number;
  source?: "manual" | "import";
};

/**
 * Insert a usage event inside the caller's existing SQLite transaction.
 * The item category is resolved from the canonical Magic Item registry.
 */
async function insertMagicItemUsageEvent(
  db: SQLite.SQLiteDatabase,
  { accountTag, itemId, quantity, usedAt, source = "manual" }: RecordMagicItemUsageInput,
  ownerContext: AuthenticatedOwnerContext,
): Promise<void> {
  const ownerUserId = ownerContext.ownerUserId;
  assertAuthenticatedOwnerContext(ownerContext);
  assertAccountAndItem(accountTag, itemId);
  assertPositiveQuantity(quantity);
  if (!Number.isSafeInteger(usedAt) || usedAt < 0) {
    throw new Error("INVALID_MAGIC_ITEM_USAGE_TIMESTAMP");
  }

  const item = getMagicItem(itemId);
  if (!item) throw new Error("UNKNOWN_MAGIC_ITEM");

  await db.runAsync(
    `INSERT INTO magic_item_usage_events
       (owner_user_id, event_id, account_player_tag, item_id, item_type, quantity, used_at, source)
     VALUES (?, lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?)`,
    [ownerUserId, accountTag, itemId, item.itemType, quantity, usedAt, source],
  );
}

/** Record usage for the currently authenticated owner only. */
export async function recordMagicItemUsageEvent(
  db: SQLite.SQLiteDatabase,
  input: RecordMagicItemUsageInput,
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  await insertMagicItemUsageEvent(db, input, ownerContext);
}

export type SetMagicItemQuantityInput = {
  accountTag: string;
  itemId: string;
  quantity: number;
};

function assertNonEmpty(value: string, field: string): void {
  if (!value.trim()) {
    throw new Error(`INVALID_${field.toUpperCase()}`);
  }
}

function assertQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error("INVALID_MAGIC_ITEM_QUANTITY");
  }
}

function assertPositiveQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("INVALID_MAGIC_ITEM_QUANTITY");
  }
}

function assertAccountAndItem(accountTag: string, itemId: string): void {
  assertNonEmpty(accountTag, "account_tag");
  assertNonEmpty(itemId, "item_id");
}

/** Read inventory for one account only. */
export async function getMagicItemInventory(
  accountTag: string,
): Promise<MagicItemInventory[]> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");

  const db = await getInitializedDB(ownerContext);
  const rows = await db.getAllAsync<{
    item_id: string;
    quantity: number;
  }>(
    `SELECT item_id, quantity
     FROM magic_item_inventory
     WHERE owner_user_id = ? AND account_player_tag = ?
     ORDER BY item_id`,
    [ownerUserId, accountTag],
  );
  assertAuthenticatedOwnerContext(ownerContext);

  return rows.map((row) => ({
    itemId: row.item_id,
    quantity: Number(row.quantity),
  }));
}

async function getMagicItemQuantityForOwner(
  accountTag: string,
  itemId: string,
  ownerContext: AuthenticatedOwnerContext,
): Promise<number> {
  const ownerUserId = ownerContext.ownerUserId;
  assertAccountAndItem(accountTag, itemId);
  const db = await getInitializedDB(ownerContext);
  const row = await db.getFirstAsync<{ quantity: number }>(
    `SELECT quantity FROM magic_item_inventory
     WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ?`,
    [ownerUserId, accountTag, itemId],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return Number(row?.quantity ?? 0);
}

/** Read quantity for the currently authenticated owner only. */
export async function getMagicItemQuantity(
  accountTag: string,
  itemId: string,
): Promise<number> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;
  return getMagicItemQuantityForOwner(accountTag, itemId, ownerContext);
}

/**
 * Set a known quantity. Zero is retained as an explicit inventory record.
 */
export async function setMagicItemQuantity({
  accountTag,
  itemId,
  quantity,
}: SetMagicItemQuantityInput): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;
  assertAccountAndItem(accountTag, itemId);
  assertQuantity(quantity);

  const db = await getInitializedDB(ownerContext);
  await db.runAsync(
    `INSERT INTO magic_item_inventory
       (owner_user_id, account_player_tag, item_id, quantity)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_user_id, account_player_tag, item_id)
     DO UPDATE SET quantity = excluded.quantity`,
    [ownerUserId, accountTag, itemId, quantity],
  );
}

/** Add quantity atomically within a single SQL statement. */
export async function addMagicItem(
  accountTag: string,
  itemId: string,
  quantity = 1,
): Promise<number> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertAccountAndItem(accountTag, itemId);
  assertPositiveQuantity(quantity);

  const db = await getInitializedDB(ownerContext);
  await db.runAsync(
    `INSERT INTO magic_item_inventory
       (owner_user_id, account_player_tag, item_id, quantity)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_user_id, account_player_tag, item_id)
     DO UPDATE SET quantity = magic_item_inventory.quantity + excluded.quantity`,
    [ownerUserId, accountTag, itemId, quantity],
  );
  return getMagicItemQuantityForOwner(accountTag, itemId, ownerContext);
}

/**
 * Record a Magic Item activation and its effect atomically.
 *
 * Inventory is intentionally not read or mutated here. The inventory screen
 * manages tracked stock independently from activation. Effect scheduling and
 * usage history are committed together so failed activations leave no partial
 * records.
 */
export async function recordMagicItemActivation({
  accountTag,
  itemId,
  effect,
  quantity = 1,
}: {
  accountTag: string;
  itemId: string;
  effect?: ActiveMagicEffect;
  /** Number of identical items activated in one action. */
  quantity?: number;
}): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;
  assertAccountAndItem(accountTag, itemId);
  assertPositiveQuantity(quantity);

  if (effect && effect.itemId !== itemId) {
    throw new Error("MAGIC_ITEM_EFFECT_ITEM_MISMATCH");
  }

  const db = await getInitializedDB(ownerContext);
  await db.execAsync("BEGIN TRANSACTION");
  try {
    if (effect) {
      const durationMs =
        effect.expiresAt == null ? undefined : effect.expiresAt - effect.startedAt;
      const latestEffect = await db.getFirstAsync<{ expires_at: number | null }>(
        "SELECT MAX(expires_at) AS expires_at FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ? AND village IS ? AND expires_at > ?",
        [ownerUserId, accountTag, itemId, effect.village ?? null, effect.startedAt],
      );
      const queuedStartAt = Math.max(
        effect.startedAt,
        Number(latestEffect?.expires_at ?? effect.startedAt),
      );
      const queuedEffect = {
        ...effect,
        startedAt: queuedStartAt,
        expiresAt: durationMs == null ? undefined : queuedStartAt + durationMs,
      };
      await db.runAsync(
        `INSERT INTO active_magic_effects
           (owner_user_id, id, account_player_tag, item_id, started_at, expires_at, village)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ownerUserId,
          queuedEffect.id,
          accountTag,
          itemId,
          queuedEffect.startedAt,
          queuedEffect.expiresAt ?? null,
          queuedEffect.village ?? null,
        ],
      );
    }

    await insertMagicItemUsageEvent(db, {
      accountTag,
      itemId,
      quantity,
      usedAt: effect?.startedAt ?? Date.now(),
    }, ownerContext);

    assertAuthenticatedOwnerContext(ownerContext);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

/** Consume a requested quantity atomically; false means inventory was insufficient. */
export async function consumeMagicItemQuantity(
  accountTag: string,
  itemId: string,
  quantity = 1,
): Promise<boolean> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertAccountAndItem(accountTag, itemId);
  assertPositiveQuantity(quantity);

  const db = await getInitializedDB(ownerContext);
  await db.execAsync("BEGIN TRANSACTION");
  try {
    const result = await db.runAsync(
      `UPDATE magic_item_inventory
       SET quantity = quantity - ?
       WHERE owner_user_id = ? AND account_player_tag = ? AND item_id = ? AND quantity >= ?`,
      [quantity, ownerUserId, accountTag, itemId, quantity],
    );

    if (result.changes !== 1) {
      await db.execAsync("ROLLBACK");
      return false;
    }

    await insertMagicItemUsageEvent(db, {
      accountTag,
      itemId,
      quantity,
      usedAt: Date.now(),
    }, ownerContext);

    assertAuthenticatedOwnerContext(ownerContext);
    await db.execAsync("COMMIT");
    return true;
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}

/** Total manually activated Magic Items for one account. Imported timers are not usage events. */
export async function getMagicItemUsageCount(accountTag: string): Promise<number> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");
  const db = await getInitializedDB(ownerContext);
  const row = await db.getFirstAsync<{ total: number | null }>(
    `SELECT COALESCE(SUM(quantity), 0) AS total
     FROM magic_item_usage_events
     WHERE owner_user_id = ? AND account_player_tag = ? AND source = 'manual'`,
    [ownerUserId, accountTag],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return Number(row?.total ?? 0);
}

/** Read timed effects for one account, including expired records for reconciliation. */
export async function getActiveMagicEffects(
  accountTag: string,
): Promise<ActiveMagicEffect[]> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;
  assertNonEmpty(accountTag, "account_tag");

  const db = await getInitializedDB(ownerContext);
  const rows = await db.getAllAsync<{
    id: string;
    item_id: string;
    started_at: number;
    expires_at: number | null;
    village: ActiveMagicEffect["village"] | null;
  }>(
    `SELECT id, item_id, started_at, expires_at, village
     FROM active_magic_effects
     WHERE owner_user_id = ? AND account_player_tag = ?
     ORDER BY started_at`,
    [ownerUserId, accountTag],
  );
  assertAuthenticatedOwnerContext(ownerContext);

  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    startedAt: Number(row.started_at),
    expiresAt: row.expires_at == null ? undefined : Number(row.expires_at),
    village: row.village ?? undefined,
  }));
}

export async function addActiveMagicEffect(
  accountTag: string,
  effect: ActiveMagicEffect,
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertAccountAndItem(accountTag, effect.itemId);
  const db = await getInitializedDB(ownerContext);
  await db.runAsync(
    `INSERT INTO active_magic_effects
       (owner_user_id, id, account_player_tag, item_id, started_at, expires_at, village)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      ownerUserId,
      effect.id,
      accountTag,
      effect.itemId,
      effect.startedAt,
      effect.expiresAt ?? null,
      effect.village ?? null,
    ],
  );
}

export async function removeActiveMagicEffect(
  accountTag: string,
  effectId: string,
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");
  assertNonEmpty(effectId, "effect_id");
  const db = await getInitializedDB(ownerContext);
  await db.runAsync(
    `DELETE FROM active_magic_effects
     WHERE owner_user_id = ? AND account_player_tag = ? AND id = ?`,
    [ownerUserId, accountTag, effectId],
  );
}

async function removeExpiredMagicEffectsForOwner(
  accountTag: string,
  now: number,
  ownerContext: AuthenticatedOwnerContext,
): Promise<number> {
  const ownerUserId = ownerContext.ownerUserId;
  assertNonEmpty(accountTag, "account_tag");
  const db = await getInitializedDB(ownerContext);
  const result = await db.runAsync(
    `DELETE FROM active_magic_effects
     WHERE owner_user_id = ? AND account_player_tag = ?
       AND expires_at IS NOT NULL
       AND expires_at <= ?`,
    [ownerUserId, accountTag, now],
  );
  return result.changes;
}

/** Delete expired effects for the currently authenticated owner only. */
export async function removeExpiredMagicEffects(
  accountTag: string,
  now = Date.now(),
): Promise<number> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;
  return removeExpiredMagicEffectsForOwner(accountTag, now, ownerContext);
}

export async function pruneExpiredMagicEffects(
  accountTag?: string,
  now = Date.now(),
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  const db = await getInitializedDB(ownerContext);
  if (accountTag) {
    await removeExpiredMagicEffectsForOwner(accountTag, now, ownerContext);
    return;
  }

  await db.runAsync(
    `DELETE FROM active_magic_effects
     WHERE owner_user_id = ? AND expires_at IS NOT NULL AND expires_at <= ?`,
    [ownerUserId, now],
  );
}

/** Replace one account's inventory atomically. */
export async function replaceMagicItemInventory(
  accountTag: string,
  inventory: MagicItemInventory[],
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");
  for (const item of inventory) {
    assertNonEmpty(item.itemId, "item_id");
    assertQuantity(item.quantity);
  }

  const db = await getInitializedDB(ownerContext);
  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync(
      "DELETE FROM magic_item_inventory WHERE owner_user_id = ? AND account_player_tag = ?",
      [ownerUserId, accountTag],
    );

    for (const item of inventory) {
      await db.runAsync(
        `INSERT INTO magic_item_inventory
           (owner_user_id, account_player_tag, item_id, quantity)
         VALUES (?, ?, ?, ?)`,
        [ownerUserId, accountTag, item.itemId, item.quantity],
      );
    }

    assertAuthenticatedOwnerContext(ownerContext);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}


/** Clear simulated potion effects after a JSON snapshot replaces progression. */
export async function clearActiveMagicEffects(accountTag: string): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");
  const db = await getInitializedDB(ownerContext);
  await db.runAsync("DELETE FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?", [ownerUserId, accountTag]);
}

/**
 * Replace imported potion timers using the same effect records used by
 * manually consumed Magic Items. Imported records are identifiable by ID.
 */
export async function replaceActiveMagicEffects(
  accountTag: string,
  effects: ActiveMagicEffect[],
): Promise<void> {
  const ownerContext = captureAuthenticatedOwnerContext();
  const ownerUserId = ownerContext.ownerUserId;

  assertNonEmpty(accountTag, "account_tag");
  for (const effect of effects) {
    assertAccountAndItem(accountTag, effect.itemId);
    assertNonEmpty(effect.id, "effect_id");
    if (!Number.isSafeInteger(effect.startedAt) || effect.startedAt < 0) {
      throw new Error("INVALID_MAGIC_ITEM_EFFECT_STARTED_AT");
    }
    if (
      effect.expiresAt != null &&
      (!Number.isSafeInteger(effect.expiresAt) || effect.expiresAt <= effect.startedAt)
    ) {
      throw new Error("INVALID_MAGIC_ITEM_EFFECT_EXPIRES_AT");
    }
  }

  const db = await getInitializedDB(ownerContext);
  await db.execAsync("BEGIN TRANSACTION");
  try {
    await db.runAsync(
      "DELETE FROM active_magic_effects WHERE owner_user_id = ? AND account_player_tag = ?",
      [ownerUserId, accountTag],
    );
    for (const effect of effects) {
      await db.runAsync(
        `INSERT INTO active_magic_effects
          (owner_user_id, id, account_player_tag, item_id, started_at, expires_at, village)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ownerUserId,
          effect.id,
          accountTag,
          effect.itemId,
          effect.startedAt,
          effect.expiresAt ?? null,
          effect.village ?? null,
        ],
      );
    }
    assertAuthenticatedOwnerContext(ownerContext);
    await db.execAsync("COMMIT");
  } catch (error) {
    await db.execAsync("ROLLBACK");
    throw error;
  }
}
