// The community contract's address. The fight has its own Contracts tab,
// Community (contracts-place.ts). The hash below opens that tab, so a link
// from the lobby, a notification, Discord or the old /community page
// (next.config.ts redirects, lib/old-addresses.ts) lands on the fight.
// No markup, no requests.

/** The hash of the Community tab of Contracts. */
export const GOAL_HASH = "#community-goal";

/** The fight's address: the Community tab of Contracts. */
export const GOAL_HREF = `/contracts${GOAL_HASH}` as const;

/** True for an address or a hash that asks for the fight. */
export function asksForGoal(address: string): boolean {
	return address.endsWith(GOAL_HASH);
}
