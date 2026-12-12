// Old addresses the server sends on (next.config.ts redirects). This file
// imports nothing, so next.config.ts and the tests read the same rules.
//
// /locker was the old name of the Loadout's cosmetics shelves. Its query
// rides along (?kind, ?item); a redirect cannot set the hash, so the Loadout
// turns ?kind into the shelf in the browser
// (components/portal/loadout-address.ts). Without a kind the old page opened
// on Paint. Temporary redirects, like the docs ones, so the address can move.
//
// A screen with two addresses keeps one: the other is sent on for good
// (permanent), so links and search results move with it.

/** A redirect rule, in the shape next.config.ts redirects() returns. */
export interface OldAddress {
	destination: string;
	has?: { key: string; type: "query" }[];
	missing?: { key: string; type: "query" }[];
	permanent: boolean;
	source: string;
}

export const LOCKER_REDIRECTS: OldAddress[] = [
	{
		destination: "/loadout",
		has: [{ key: "kind", type: "query" }],
		permanent: false,
		source: "/locker",
	},
	{
		destination: "/loadout?kind=paint",
		missing: [{ key: "kind", type: "query" }],
		permanent: false,
		source: "/locker",
	},
];

// /community was the boss fight's own page. The fight now lives on the
// Contracts tab, in a dialog the hash opens
// (components/community/goal-address.ts), so old links land on it open.
export const COMMUNITY_REDIRECTS: OldAddress[] = [
	{
		destination: "/contracts#community-goal",
		permanent: false,
		source: "/community",
	},
];

// /expeditions was a second address for the Expeditions lobby, the same
// screen as /play/expeditions, which was already its canonical page. Each
// playlist has one address under /play, so /expeditions is sent there for
// good, query and all (?party= links keep working).
export const PLAY_REDIRECTS: OldAddress[] = [
	{
		destination: "/play/expeditions",
		permanent: true,
		source: "/expeditions",
	},
];
