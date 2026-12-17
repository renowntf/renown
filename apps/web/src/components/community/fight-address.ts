// What the fight's address says beyond the Contracts tab (goal-address.ts):
// which boss is on the stage (?boss=, the season boss when it is not there,
// so Back and Forward move between bosses) and which tab of the details is
// open (?more=, gone once it closes). The hash that opens the Community tab
// stays as it is. No markup, no requests.

export const BOSS_PARAM = "boss";
export const MORE_PARAM = "more";

/** The details' tabs, in the order the page lists them. */
export const MORE_TABS = [
	"reports",
	"damage",
	"phases",
	"orders",
	"mercs",
] as const;

export type MoreTab = (typeof MORE_TABS)[number];

export function isMoreTab(value: string | null | undefined): value is MoreTab {
	return MORE_TABS.includes(value as MoreTab);
}

export interface FightAddress {
	/** The picked boss's goal id, or null for the first (the season's). */
	boss: string | null;
	/** The open details tab, or null when the details are closed. */
	more: MoreTab | null;
}

/** The boss and the open tab a query string asks for. */
export function readFightAddress(search: string): FightAddress {
	const params = new URLSearchParams(search);
	const boss = params.get(BOSS_PARAM);
	const more = params.get(MORE_PARAM);
	return { boss: boss || null, more: isMoreTab(more) ? more : null };
}

/** The query string with the boss or the tab changed ("" when nothing is
 * left), the other parameters kept. */
export function fightSearch(
	search: string,
	change: Partial<FightAddress>
): string {
	const params = new URLSearchParams(search);
	for (const [key, value] of [
		[BOSS_PARAM, change.boss],
		[MORE_PARAM, change.more],
	] as const) {
		if (value === undefined) {
			continue;
		}
		if (value === null) {
			params.delete(key);
		} else {
			params.set(key, value);
		}
	}
	const text = params.toString();
	return text ? `?${text}` : "";
}
