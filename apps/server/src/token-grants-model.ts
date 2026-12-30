// Freelance tokens given on the site: one document per merc and grant, in
// `renown_token_grants`. How one is claimed and handed to a game server:
// token-grants.ts. Who gets one: the tool of that grant.

export const TOKEN_GRANTS = "renown_token_grants";

/**
 * One Freelance token of the merc's choice for the tokens they lost before
 * the #262 fix (#269). Given out by tools/grant-token-makegood.ts.
 */
export const MAKEGOOD_262 = "makegood-262";

export interface StoredTokenGrant {
	/** `<Steam ID>:<grant id>`: a merc has each grant once. */
	_id: string;
	/** When a game server took the token, or null. */
	announcedAt: Date | null;
	/** The game server that took it. */
	announcedBy: string | null;
	/** When the merc picked their token; null while the claim waits. */
	claimedAt: Date | null;
	createdAt: Date;
	/** The delivery the token went with (payout-delivery.ts). */
	deliveryId?: string | null;
	grantId: string;
	steamId: string;
	/** The inventory key of the token picked, or null. */
	token: string | null;
}

/** A picked token a game server is told to add to the merc's. */
export interface TokenGrantNews {
	/** The grant it comes from. */
	id: string;
	/** Its inventory key: `class:freelance:scout`. */
	token: string;
}

export function tokenGrantId(steamId: string, grantId: string): string {
	return `${steamId}:${grantId}`;
}
