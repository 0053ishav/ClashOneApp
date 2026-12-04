import type { ClashOneSupabaseClient } from "@/services/supabase/supabaseClient";
import {
  assertAuthenticatedOwnerContext,
  type AuthenticatedOwnerContext,
} from "@/services/authenticatedOwnerContext";
import { getDB } from "@/db/database";
import { storage } from "@/storage/mmkv";

const OWNER_PRIVATE_TABLES = [
  "planner_plan_items",
  "planner_plans",
  "structure_instances",
  "upgrades",
  "entities",
  "magic_item_inventory",
  "active_magic_effects",
  "imported_boosts",
  "gold_pass_settings",
  "re_engagement_boost_settings",
  "building_progress",
  "magic_item_usage_events",
  "accounts",
  // Delete this last: progression-table cascades fire dirty triggers during cleanup.
  "progression_sync_state",
  // Owner backup state is removed after per-village trigger metadata.
  "owner_progression_backup_state",
] as const;

/**
 * Erases the signed-in owner's cloud progression and local SQLite records.
 * Supabase RLS derives the cloud owner from the Clerk JWT; no owner ID is
 * accepted by the cloud repository.
 */
export async function deleteClashOneAccountData(
  client: ClashOneSupabaseClient | null,
  ownerContext: AuthenticatedOwnerContext,
): Promise<void> {
  assertAuthenticatedOwnerContext(ownerContext);

  if (client) {
    const { error: ownerBackupError } = await client
      .from("owner_progression_backups")
      .delete()
      .not("owner_user_id", "is", null);
    if (ownerBackupError) throw ownerBackupError;

    const { error } = await client
      .from("player_accounts")
      .delete()
      .not("player_tag", "is", null);
    if (error) throw error;
  }

  assertAuthenticatedOwnerContext(ownerContext);
  const db = await getDB();
  assertAuthenticatedOwnerContext(ownerContext);

  await db.withTransactionAsync(async () => {
    assertAuthenticatedOwnerContext(ownerContext);
    for (const table of OWNER_PRIVATE_TABLES) {
      await db.runAsync(
        `DELETE FROM ${table} WHERE owner_user_id = ?`,
        [ownerContext.ownerUserId],
      );
    }
    assertAuthenticatedOwnerContext(ownerContext);
  });

  assertAuthenticatedOwnerContext(ownerContext);

  // Remove only owner-namespaced MMKV entries; shared game-data caches remain.
  const ownerId = ownerContext.ownerUserId;
  for (const key of storage.getAllKeys()) {
    if (key.endsWith(`_${ownerId}`) || key.includes(`_${ownerId}_`)) {
      storage.remove(key);
    }
  }
}
