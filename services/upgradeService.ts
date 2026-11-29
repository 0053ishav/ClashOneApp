import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { Upgrade } from "@/types/upgrade";
import { deriveCompletionState } from "@/utils/deriveCompletionState";
import { getActiveMagicEffects } from "@/services/magicItemService";
import { applyMagicItemEffectsToUpgrades } from "@/engine/magicItems/applyMagicItemEffectsToUpgrades";

function parseCraftedModuleLevels(value: unknown): Record<number, number> | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;

  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;

    const levels: Record<number, number> = {};
    for (const [moduleId, level] of Object.entries(parsed)) {
      if (/^\d+$/.test(moduleId) && typeof level === "number" && Number.isFinite(level) && level >= 0) {
        levels[Number(moduleId)] = level;
      }
    }
    return Object.keys(levels).length > 0 ? levels : undefined;
  } catch {
    return undefined;
  }
}


/**
 * Get all builder upgrades for an account
 */

export async function getUpgrades(tag: string): Promise<Upgrade[]> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  

  const rows = await db.getAllAsync(
    `SELECT * FROM upgrades WHERE owner_user_id = ? AND account_player_tag=?`,
    [ownerUserId, tag]
  );
  const normalized: Upgrade[] = rows.map((r: any) => ({
    id: r.id,
    accountTag: r.account_player_tag,
    village: r.village ?? "home",
    dataId: r.data_id,
    entity: r.entity,

    type: r.type,
    subType: r.sub_type,
    upgradeType: r.upgrade_type,

    builderSlot:
      r.builder_slot === "G"
        ? "G"
        : r.builder_slot != null
          ? Number(r.builder_slot)
          : undefined,

    builderType: r.builder_type,

    labSlot:
      r.lab_slot === "GOBLIN"
        ? "GOBLIN"
        : r.lab_slot === "NORMAL"
          ? "NORMAL"
          : undefined,

    startTime: Number(r.start_time),
    durationMinutes: Number(r.duration_minutes),
    endTime: Number(r.finish_timestamp),


    hasHelper: r.has_helper === 1,
    recurrentHelper: r.recurrent_helper === 1,
    helperAppliedSeconds: Number(r.helper_applied_seconds ?? 0),

    currentLevel: r.current_level ?? undefined,
    nextLevel: r.next_level ?? undefined,

    isCompleted: !!r.is_completed,
    source: r.source,

    isCrafted: r.is_crafted === 1,
    moduleId: r.module_id,
    craftedModuleLevels: parseCraftedModuleLevels(r.crafted_module_levels),
    upgradeKind: r.upgrade_kind === "SUPERCHARGE" ? "SUPERCHARGE" : "NORMAL",
    currentSuperchargeLevel: r.current_supercharge_level ?? undefined,
    nextSuperchargeLevel: r.next_supercharge_level ?? undefined,
  }));
  assertAuthenticatedOwnerContext(ownerContext);
  const activeEffects = await getActiveMagicEffects(tag);
  assertAuthenticatedOwnerContext(ownerContext);
  return deriveCompletionState(
    applyMagicItemEffectsToUpgrades(normalized, activeEffects),
  );
}


export async function getActiveUpgrades(tag: string): Promise<Upgrade[]> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  
  const now = Date.now();

  const rows = await db.getAllAsync(
    `SELECT *
     FROM upgrades
     WHERE owner_user_id = ? AND account_player_tag=?
     AND is_completed=0
     AND finish_timestamp>?`,
    [ownerUserId, tag, now]
  );

  const normalized: Upgrade[] = rows.map((r: any) => ({
    id: r.id,
    accountTag: r.account_player_tag,
    village: r.village ?? "home",

    dataId: r.data_id,
    entity: r.entity,

    type: r.type,
    subType: r.sub_type,
    upgradeType: r.upgrade_type,

    builderSlot:
      r.builder_slot === "G"
        ? "G"
        : r.builder_slot != null
          ? Number(r.builder_slot)
          : undefined,
    builderType: r.builder_type,

    labSlot:
      r.lab_slot === "GOBLIN"
        ? "GOBLIN"
        : r.lab_slot === "NORMAL"
          ? "NORMAL"
          : undefined,

    startTime: Number(r.start_time),
    durationMinutes: Number(r.duration_minutes),
    endTime: Number(r.finish_timestamp),

    hasHelper: r.has_helper === 1,
    recurrentHelper: r.recurrent_helper === 1,
    helperAppliedSeconds: Number(r.helper_applied_seconds ?? 0),
    currentLevel: r.current_level ?? undefined,
    nextLevel: r.next_level ?? undefined,

    isCrafted: r.is_crafted === 1,
    moduleId: r.module_id,
    craftedModuleLevels: parseCraftedModuleLevels(r.crafted_module_levels),
    upgradeKind: r.upgrade_kind === "SUPERCHARGE" ? "SUPERCHARGE" : "NORMAL",
    currentSuperchargeLevel: r.current_supercharge_level ?? undefined,
    nextSuperchargeLevel: r.next_supercharge_level ?? undefined,

    isCompleted: !!r.is_completed,
    source: r.source,
  }));
  assertAuthenticatedOwnerContext(ownerContext);
  const activeEffects = await getActiveMagicEffects(tag);
  assertAuthenticatedOwnerContext(ownerContext);
  return applyMagicItemEffectsToUpgrades(normalized, activeEffects)
    .filter((upgrade) => !upgrade.isCompleted && upgrade.endTime > now);
}


/**
 * Insert a single upgrade
 */

export async function addUpgrade(tag: string, upgrade: Upgrade) {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  

  if (upgrade.upgradeType === "BUILDER") {
    const existing = await db.getFirstAsync(
      `SELECT id 
      FROM upgrades
      WHERE owner_user_id = ? AND account_player_tag=? 
      AND village=?
      AND builder_slot=?
      AND is_completed=0`,
      [ownerUserId, tag, upgrade.village, String(upgrade.builderSlot)]
    );

    if (existing) {
      throw new Error("BUILDER_SLOT_OCCUPIED");
    }
  }

  if (upgrade.upgradeType === "LAB") {
    const existing = await db.getFirstAsync(
      `SELECT id 
      FROM upgrades
      WHERE owner_user_id = ? AND account_player_tag=?
      AND village=? 
      AND upgrade_type='LAB'
      AND is_completed=0`,
      [ownerUserId, tag, upgrade.village]
    );

    if (existing) throw new Error("LAB_ALREADY_RUNNING");
  }

  if (upgrade.upgradeType === "PET") {
    const existing = await db.getFirstAsync(
      `SELECT id FROM upgrades
     WHERE owner_user_id = ? AND account_player_tag=? 
     AND upgrade_type='PET'
     AND is_completed=0`,
      [ownerUserId, tag]
    );

    if (existing) throw new Error("PET_HOUSE_OCCUPIED");
  }

  assertAuthenticatedOwnerContext(ownerContext);
  await db.runAsync(
    `INSERT INTO upgrades
  (
    owner_user_id,
    id,
    account_player_tag,
    village,
    data_id,
    entity,
    type,
    sub_type,
    upgrade_type,
    builder_slot,
    builder_type,
    lab_slot,
    current_level,
    next_level,
    start_time,
    duration_minutes,
    finish_timestamp,
    has_helper,
    recurrent_helper,
    helper_applied_seconds,
    is_completed,
    source,
    is_crafted,
    module_id,
    crafted_module_levels,
    upgrade_kind,
    current_supercharge_level,
    next_supercharge_level
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ownerUserId,
      upgrade.id,
      tag,
      upgrade.village ?? "home",
      upgrade.dataId ?? null,
      upgrade.entity,

      upgrade.type,
      upgrade.subType ?? null,
      upgrade.upgradeType,

      upgrade.builderSlot != null ? String(upgrade.builderSlot) : null,
      upgrade.builderType ?? null,

      upgrade.labSlot ?? null,

      upgrade.currentLevel ?? null,
      upgrade.nextLevel ?? null,

      upgrade.startTime,
      upgrade.durationMinutes,
      upgrade.endTime,

      upgrade.hasHelper ? 1 : 0,
      upgrade.recurrentHelper ? 1 : 0,
      upgrade.helperAppliedSeconds ?? 0,

      upgrade.isCompleted ? 1 : 0,
      upgrade.source ?? null,

      upgrade.isCrafted ? 1 : 0,
      upgrade.moduleId ?? null,
      upgrade.craftedModuleLevels ? JSON.stringify(upgrade.craftedModuleLevels) : null,
      upgrade.upgradeKind ?? "NORMAL",
      upgrade.currentSuperchargeLevel ?? null,
      upgrade.nextSuperchargeLevel ?? null,
    ]
  );
}

/**
 * Delete one upgrade
 */
export async function deleteUpgrade(id: string) {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  

  await db.runAsync(
    `DELETE FROM upgrades WHERE owner_user_id = ? AND id=?`,
    [ownerUserId, id]
  );
}

export async function cleanupCompletedUpgrades(tag: string) {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  
  const now = Date.now();

  await db.runAsync(
    `DELETE FROM upgrades
     WHERE owner_user_id = ? AND account_player_tag=?
     AND finish_timestamp <= ?`,
    [ownerUserId, tag, now]
  );
}

export async function completeFinishedUpgrades(tag: string) {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  
  const now = Date.now();

  await db.runAsync(
    `UPDATE upgrades
     SET is_completed = 1
     WHERE owner_user_id = ? AND account_player_tag = ?
     AND is_completed = 0
     AND finish_timestamp <= ?`,
    [ownerUserId, tag, now]
  );
}

export async function insertTestUpgrade({
  tag,
  type,
  delayMs,
}: {
  tag: string;
  type: "BUILDER" | "LAB" | "PET";
  delayMs: number;
}): Promise<unknown[]> {
  if (!tag.trim()) throw new Error("INVALID_ACCOUNT_TAG");

  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
  const now = Date.now();
  const entityType =
    type === "BUILDER" ? "BUILDING" : type === "LAB" ? "LAB" : "PET";

  assertAuthenticatedOwnerContext(ownerContext);
  await db.runAsync(
    `INSERT INTO upgrades (
      owner_user_id,
      id,
      account_player_tag,
      data_id,
      entity,
      type,
      upgrade_type,
      builder_slot,
      builder_type,
      lab_slot,
      start_time,
      duration_minutes,
      finish_timestamp,
      is_completed,
      source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ownerUserId,
      Math.random().toString(),
      tag,
      999,
      "Test Upgrade",
      entityType,
      type,
      type === "BUILDER" ? "99" : null,
      type === "BUILDER" ? "NORMAL" : null,
      type === "LAB" ? "NORMAL" : null,
      now,
      Math.ceil(delayMs / 60000),
      now + delayMs,
      0,
      "DEV",
    ],
  );
  assertAuthenticatedOwnerContext(ownerContext);
  return db.getAllSync(
    `SELECT * FROM upgrades
     WHERE owner_user_id = ? AND account_player_tag = ?
     ORDER BY start_time DESC LIMIT 1`,
    [ownerUserId, tag],
  );
}
