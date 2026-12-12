// The example mercs of the party mock (dev-mock-party.ts): the signed-in
// merc, the class each one plays and their Steam friends. Example data only.

import type { SteamFriend } from "../packages/game-data/src/index";
import { EXAMPLE_MERC } from "./dev-mock-examples";

export const ME = {
	displayName: EXAMPLE_MERC.displayName,
	image: null as string | null,
	steamId: EXAMPLE_MERC.steamId,
};

/**
 * EXAMPLE DATA: the class each example merc will play, for the squad
 * lineup (the proposed `playerClass`, see docs/lobby-and-queue.mdx). The
 * Example Soldier of the inviting party (MOCK_PARTY=invited) has none, so
 * a merc with no class shows too. MOCK_CLASS=spy makes the signed-in
 * example merc another class (to see a taunt on each class's model), and
 * MOCK_CLASS= with nothing after it leaves them without one.
 */
export const CLASSES: Readonly<Record<string, string>> = {
	[EXAMPLE_MERC.steamId]: process.env.MOCK_CLASS ?? "soldier",
	"76561198000000011": "heavy",
	"76561198000000012": "medic",
	"76561198000000013": "engineer",
	"76561198000000014": "scout",
	"76561198000000015": "demoman",
	"76561198000000021": "pyro",
	"76561198000000016": "sniper",
	"76561198000000022": "spy",
	"76561198000000023": "heavy",
	"76561198000000099": "pyro",
};

/** EXAMPLE DATA: when an example merc last ran with the signed-in one. */
const hoursAgo = (hours: number) =>
	new Date(Date.now() - hours * 3_600_000).toISOString();

export const FRIENDS: (Omit<SteamFriend, "invited" | "inParty"> & {})[] = [
	{
		displayName: "Example Heavy",
		lastPlayedAt: hoursAgo(26),
		level: 14,
		playedTogether: 5,
		image: null,
		onRenown: true,
		status: "in_tf2",
		steamId: "76561198000000011",
	},
	{
		displayName: "Example Medic",
		lastPlayedAt: hoursAgo(3),
		level: 9,
		playedTogether: 2,
		image: null,
		onRenown: true,
		status: "online",
		steamId: "76561198000000012",
	},
	{
		displayName: "Example Engie",
		level: 4,
		image: null,
		onRenown: true,
		status: "away",
		steamId: "76561198000000013",
	},
	{
		displayName: "Example Scout",
		image: null,
		onRenown: false,
		status: "online",
		steamId: "76561198000000014",
	},
	{
		displayName: "Example Demo",
		lastPlayedAt: hoursAgo(24 * 9),
		level: 21,
		playedTogether: 1,
		image: null,
		onRenown: true,
		status: "offline",
		steamId: "76561198000000015",
	},
	{
		displayName: "Example Sniper",
		image: null,
		onRenown: false,
		status: "offline",
		steamId: "76561198000000016",
	},
];
