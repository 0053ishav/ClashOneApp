/**
 * Identity primitives for user-owned Clash One progression.
 *
 * A player tag identifies a Clash of Clans profile. It is not an owner ID.
 * Every private account operation must carry both values.
 */

declare const clerkUserIdBrand: unique symbol;
declare const playerTagBrand: unique symbol;

export type ClerkUserId = string & {
  readonly [clerkUserIdBrand]: "ClerkUserId";
};

export type PlayerTag = string & {
  readonly [playerTagBrand]: "PlayerTag";
};

export interface UserAccountKey {
  readonly ownerUserId: ClerkUserId;
  readonly playerTag: PlayerTag;
}

/**
 * Create a validated Clerk subject value from the authenticated session.
 * Do not construct this from user-editable metadata or request parameters.
 */
export function toClerkUserId(value: string | null | undefined): ClerkUserId {
  const normalized = value?.trim();

  if (!normalized) {
    throw new Error("INVALID_CLERK_USER_ID");
  }

  return normalized as ClerkUserId;
}

/**
 * Normalize a Clash of Clans player tag for stable local identity.
 * The API commonly represents tags with a leading '#'; storage always does.
 */
export function toPlayerTag(value: string | null | undefined): PlayerTag {
  const normalized = value?.trim().toUpperCase();

  if (!normalized) {
    throw new Error("INVALID_PLAYER_TAG");
  }

  const tag = normalized.startsWith("#") ? normalized : `#${normalized}`;

  if (tag.length < 4 || tag.length > 16 || !/^#[A-Z0-9]+$/.test(tag)) {
    throw new Error("INVALID_PLAYER_TAG");
  }

  return tag as PlayerTag;
}

export function createUserAccountKey(
  ownerUserId: ClerkUserId,
  playerTag: PlayerTag,
): UserAccountKey {
  return { ownerUserId, playerTag };
}
