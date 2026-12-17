// Where the merc is on the community fight, in the address: the boss they
// picked (?boss=<goal id>) and the details tab open (?more=<tab>). It is
// written in place (replaceState), keeping the path, the Contracts tab's
// hash and the history entry's own state, so a reload and Back and Forward
// come back to the same boss and tab.

export const MORE_TABS = [
	"reports",
	"damage",
	"phases",
	"orders",
	"mercs",
] as const;

export type MoreTab = (typeof MORE_TABS)[number];

export const BOSS_PARAM = "boss";
export const MORE_PARAM = "more";

export function isMoreTab(value: string | null): value is MoreTab {
	return MORE_TABS.includes(value as MoreTab);
}

/** The boss and tab in an address's query. */
export function readPlace(search: string): {
	boss: string | null;
	more: MoreTab | null;
} {
	const params = new URLSearchParams(search);
	const more = params.get(MORE_PARAM);
	return {
		boss: params.get(BOSS_PARAM) || null,
		more: isMoreTab(more) ? more : null,
	};
}

/** The address with the boss or tab changed (null drops it). */
export function placeUrl(
	href: string,
	change: { boss?: string | null; more?: MoreTab | null }
): string {
	const url = new URL(href);
	for (const [name, value] of [
		[BOSS_PARAM, change.boss],
		[MORE_PARAM, change.more],
	] as const) {
		if (value === undefined) {
			continue;
		}
		if (value === null) {
			url.searchParams.delete(name);
		} else {
			url.searchParams.set(name, value);
		}
	}
	return `${url.pathname}${url.search}${url.hash}`;
}

/** Writes the change into the address in place. */
export function writePlace(change: {
	boss?: string | null;
	more?: MoreTab | null;
}): void {
	const next = placeUrl(window.location.href, change);
	const now = `${window.location.pathname}${window.location.search}${window.location.hash}`;
	if (next !== now) {
		window.history.replaceState(window.history.state, "", next);
	}
}
