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

/** A condition on the request: a query key, or a header whose value
 * matches the regular expression in value. */
export type AddressCondition =
	| { key: string; type: "query" }
	| { key: string; type: "header"; value: string };

/** A redirect rule, in the shape next.config.ts redirects() returns. */
export interface OldAddress {
	destination: string;
	has?: AddressCondition[];
	missing?: AddressCondition[];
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

// /match is a run's report, which the game opens in its MOTD window with the
// run named (/match?runId=). Without a run there is no report to show, so
// the bare address goes to Records, where the runs are, for good.
export const MATCH_REDIRECTS: OldAddress[] = [
	{
		destination: "/records",
		missing: [{ key: "runId", type: "query" }],
		permanent: true,
		source: "/match",
	},
];

// /m/<run> is the short address of a run's report. The game writes it in chat
// for a merc whose MOTD window is off (renown/end_screen.inc,
// FormatRenownEndScreenChatLink), so it must open the same report.
export const RUN_LINK_REDIRECTS: OldAddress[] = [
	{
		destination: "/match?runId=:run",
		permanent: false,
		source: "/m/:run",
	},
];

// /pick is the Gauntlet perk pick, which only the game's MOTD window can use:
// every MOTD sign-in lands on /pick?ingame=1 (packages/auth
// steam-openid-verify.ts, MOTD_FLAG), and the window's user agent says
// "Valve Client/" (lib/in-game.ts). A browser with neither has nothing to
// pick, so it goes to the Gauntlet's Play page, where the perks are.
export const PICK_REDIRECTS: OldAddress[] = [
	{
		destination: "/play/gauntlet",
		missing: [
			{ key: "ingame", type: "query" },
			{ key: "user-agent", type: "header", value: ".*Valve Client/.*" },
		],
		permanent: true,
		source: "/pick",
	},
];
