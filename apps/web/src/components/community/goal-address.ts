// The community goal's address. The fight lives on the Contracts tab: its
// card heads the tab, and the whole fight opens over it in a dialog
// (community-goal-dialog.tsx). The hash below opens that dialog, so a link
// from the lobby, a notification, Discord or the old /community page
// (next.config.ts redirects, lib/old-addresses.ts) lands on the fight.
// No markup, no requests.

/** The hash that opens the fight over Contracts. */
export const GOAL_HASH = "#community-goal";

/** The fight's address: Contracts with the dialog open. */
export const GOAL_HREF = `/contracts${GOAL_HASH}` as const;

/** True for an address or a hash that asks for the fight. */
export function asksForGoal(address: string): boolean {
	return address.endsWith(GOAL_HASH);
}
