// The mercs of the trading mock (see dev-mock-trades.ts) and what each
// holds. EXAMPLE DATA ONLY, kept in memory until the mock stops. Every merc
// but the two example users is a bot.

import type {
	TradePartnerSource,
	TradePlayer,
	TradeTokens,
} from "../packages/game-data/src/index";
import {
	COSMETIC_CATALOG,
	type HeadSize,
	isTradableCosmetic,
	ROBOT_HEAD_KINDS,
	TRADE_BARS_ID,
	tradeHeadOf,
	tradeItemOf,
} from "../packages/game-data/src/index";

export const MOCK_USER_ID = "example-user";
export const MOCK_SECOND_USER_ID = "example-user-2";

/** An item the Store sells for bars, by its kind. */
export function itemGood(kind: string, nth = 0): string {
	const items = COSMETIC_CATALOG.filter(
		(item) => item.kind === kind && isTradableCosmetic(item)
	);
	return tradeItemOf(items[nth]?.id ?? "");
}

/** A robot head of a size. */
export function headGood(size: HeadSize, nth: number): string {
	const heads = ROBOT_HEAD_KINDS.filter((kind) => kind.size === size);
	return tradeHeadOf(heads[nth]?.id ?? "");
}

/** What each merc can trade: bars, items and robot heads. */
const GOODS: Readonly<Record<string, Record<string, number>>> = {
	"example-engie": { [headGood("giant", 1)]: 2, [TRADE_BARS_ID]: 25 },
	"example-heavy": {
		[headGood("boss", 0)]: 2,
		[headGood("robot", 3)]: 9,
		[itemGood("australium")]: 1,
		[itemGood("frame")]: 1,
		[TRADE_BARS_ID]: 180,
	},
	"example-medic": {
		[headGood("robot", 4)]: 5,
		[itemGood("nameplate")]: 1,
		[itemGood("paint", 1)]: 1,
		[TRADE_BARS_ID]: 90,
	},
	"example-pyro": { [headGood("robot", 5)]: 4, [TRADE_BARS_ID]: 12 },
	"example-scout": {
		[headGood("robot", 1)]: 7,
		[itemGood("noisemaker")]: 1,
		[TRADE_BARS_ID]: 40,
	},
	"example-sniper": { [itemGood("pose")]: 1, [TRADE_BARS_ID]: 60 },
	"example-spy": { [headGood("robot", 2)]: 3 },
	[MOCK_SECOND_USER_ID]: {
		[headGood("giant", 2)]: 3,
		[itemGood("backdrop")]: 1,
		[itemGood("sheen")]: 1,
		[TRADE_BARS_ID]: 75,
	},
	[MOCK_USER_ID]: {
		[headGood("buster", 0)]: 1,
		[headGood("giant", 0)]: 2,
		[headGood("robot", 0)]: 12,
		[headGood("robot", 1)]: 4,
		[itemGood("frame", 1)]: 1,
		[itemGood("hat")]: 1,
		[itemGood("paint")]: 1,
		[TRADE_BARS_ID]: 120,
	},
};

export interface Merc {
	/** The mercs this one blocked. */
	blocked: Set<string>;
	bot: boolean;
	displayName: string;
	goods: Record<string, number>;
	/** Keeps the backpack private. */
	hidesGoods: boolean;
	id: string;
	lastSeen: number;
	online: boolean;
	seasonLevel: number;
	source: TradePartnerSource;
	tokens: Record<string, number>;
}

function merc(
	id: string,
	displayName: string,
	seasonLevel: number,
	source: TradePartnerSource,
	online: boolean,
	tokens: Record<string, number>,
	bot = true
): Merc {
	return {
		blocked: new Set(),
		bot,
		displayName,
		goods: { ...GOODS[id] },
		hidesGoods: id === "example-sniper",
		id,
		lastSeen: 0,
		online,
		seasonLevel,
		source,
		tokens,
	};
}

export const MERCS = new Map<string, Merc>(
	[
		merc(
			MOCK_USER_ID,
			"Example Merc",
			18,
			"friend",
			false,
			{
				"class:commando:medic": 1,
				"class:freelance:demoman": 2,
				"class:freelance:engineer": 3,
				"class:freelance:heavy": 6,
				"class:freelance:medic": 9,
				"class:freelance:scout": 4,
				"class:freelance:soldier": 14,
				"class:mercenary:medic": 1,
				"class:mercenary:soldier": 2,
				"weapon:freelance:melee": 5,
				"weapon:freelance:primary": 11,
				"weapon:mercenary:primary": 1,
			},
			false
		),
		merc(
			MOCK_SECOND_USER_ID,
			"Example Demo",
			27,
			"friend",
			false,
			{
				"class:commando:demoman": 1,
				"class:freelance:demoman": 12,
				"class:freelance:pyro": 5,
				"class:mercenary:demoman": 3,
				"weapon:freelance:secondary": 8,
				"weapon:mercenary:melee": 2,
			},
			false
		),
		merc("example-heavy", "Example Heavy", 31, "friend", true, {
			"class:commando:heavy": 2,
			"class:elite:heavy": 1,
			"class:freelance:heavy": 22,
			"class:mercenary:heavy": 4,
			"class:mercenary:soldier": 1,
			"weapon:commando:primary": 1,
			"weapon:freelance:primary": 9,
			"weapon:mercenary:primary": 3,
		}),
		merc("example-medic", "Example Medic", 44, "friend", true, {
			"class:commando:medic": 3,
			"class:elite:medic": 2,
			"class:freelance:medic": 31,
			"class:mercenary:medic": 6,
			"weapon:elite:secondary": 1,
			"weapon:mercenary:secondary": 4,
		}),
		merc("example-engie", "Example Engie", 9, "squad", false, {
			"class:freelance:engineer": 7,
			"class:mercenary:engineer": 2,
			"weapon:freelance:melee": 4,
		}),
		merc("example-scout", "Example Scout", 12, "squad", true, {
			"class:freelance:scout": 15,
			"class:mercenary:scout": 1,
			"weapon:freelance:primary": 6,
			"weapon:freelance:secondary": 3,
		}),
		merc("example-pyro", "Example Pyro", 22, "search", false, {
			"class:freelance:pyro": 10,
			"class:mercenary:pyro": 2,
		}),
		merc("example-sniper", "Example Sniper", 36, "search", true, {
			"class:commando:sniper": 1,
			"class:freelance:sniper": 18,
			"weapon:mercenary:primary": 2,
		}),
		merc("example-spy", "Example Spy", 5, "search", false, {
			"class:freelance:spy": 3,
		}),
	].map((entry) => [entry.id, entry])
);

export function isOnline(player: Merc): boolean {
	return player.bot ? player.online : Date.now() - player.lastSeen < 90_000;
}

export function playerOf(player: Merc): TradePlayer {
	// Example mercs have no Steam picture: their class icon stands in.
	const className = player.displayName.split(" ").at(-1)?.toLowerCase() ?? "";
	const icon = { demo: "demoman", engie: "engineer", merc: "soldier" }[
		className
	];
	return {
		avatarUrl: `/assets/tf2/class-${icon ?? className}.png`,
		displayName: player.displayName,
		id: player.id,
		online: isOnline(player),
		seasonLevel: player.seasonLevel,
	};
}

/** Whether one of the two blocked the other. */
export function apart(one: Merc, other: Merc): boolean {
	return one.blocked.has(other.id) || other.blocked.has(one.id);
}

/** The tokens of an example merc, for the profile the mock sends. */
export function mockTradeTokens(userId: string): TradeTokens {
	return MERCS.get(userId)?.tokens ?? {};
}

/** What the API says when one side of a trade is not right (checkTradeSide). */
export const SIDE_PROBLEMS = {
	"not-held": "You no longer have all of that.",
	"not-tradable": "One of those items cannot be traded.",
	"too-many": "That is too many different items for one trade.",
} as const;
