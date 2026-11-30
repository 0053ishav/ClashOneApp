import { openAuthenticatedOwnerDatabase } from "@/services/ownerScopedDatabase";
import { assertAuthenticatedOwnerContext } from "@/services/authenticatedOwnerContext";
import { EntityRecord } from "@/types/upgrade";

export async function getEntities(tag: string): Promise<EntityRecord[]> {
  const { ownerContext, ownerUserId, db } = await openAuthenticatedOwnerDatabase();
// const rows = await db.getAllAsync(
//   `SELECT * FROM entities`
// );

// console.log("🗄 FULL ENTITY TABLE", rows);

  const rows = await db.getAllAsync(
    `SELECT * FROM entities WHERE owner_user_id = ? AND account_player_tag=?`,
    [ownerUserId, tag]
  );
  assertAuthenticatedOwnerContext(ownerContext);
  // console.log(
  //   "📖 getEntities RAW",
  //   tag,
  //   rows,
  // );
  return rows.map((r: any) => ({
    id: r.id,
    accountTag: r.account_player_tag,

    dataId: r.data_id,
    type: r.type,

    level: r.level,
    cooldown: r.cooldown ?? undefined,
  }));
}