import {
	classClearMissionName,
	cosmeticItem,
	currentServerId,
	formatBars,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";

import { grantSource } from "./source-words";

// The words of a bar ledger entry (bar-store.ts) as a history line. The
// entry's key says what paid or took the bars, its reason why.

/** Bars a game server's run paid: the second part of the key is the server. */
const SERVER_KEYS: ReadonlySet<string> = new Set([
	"bar-bundle",
	"chaos-crystal",
	"extraction",
	"five-star",
	"gold-bar",
	"wave",
]);

const KEY_SOURCES: Readonly<Record<string, string>> = {
	buy: "Store",
	"career-rank": "Levels",
	contract: "Contracts",
	heads: "Robot heads",
	order: "Contracts",
	refund: "Store",
	"season-level": "Season",
	"season-levelup": "Season",
	"season-pass": "Season pass",
	trade: "Trades",
};

/** "10 bars (daily-duty)": how a reward grant's reason ends. */
const GRANT_SOURCE = / \(([a-z-]+)\)$/;
/** "Wave 3 cleared on <mission>", "<mission> cleared at 5 stars". */
const WAVE_MISSION = /^(Wave \d+ cleared on )(\S+)$/;
const STAR_MISSION = /^(\S+)( cleared at 5 stars)$/;
const BOUGHT_SPELL = /^(?:imprint|spell):/;
/** An item bought again after it was traded away (bar-spend.ts). */
const BOUGHT_AGAIN = /:again:\d+$/;

export function barLineWords(
	key: string,
	reason: string,
	amount: number
): { reason: string; source: string } {
	const [kind = "", second = ""] = key.split(":");
	if (SERVER_KEYS.has(kind)) {
		return { reason: missionReason(reason), source: currentServerId(second) };
	}
	if (kind === "grant") {
		const source = grantSource(GRANT_SOURCE.exec(reason)?.[1] ?? "");
		const label = reason.replace(GRANT_SOURCE, "");
		// A grant of bars alone is labelled with its bars: the amount says that.
		return { reason: label === formatBars(amount) ? source : label, source };
	}
	return { reason, source: KEY_SOURCES[kind] ?? "Renown" };
}

function missionReason(reason: string): string {
	return reason
		.replace(
			WAVE_MISSION,
			(_, start: string, mission: string) =>
				`${start}${classClearMissionName(mission)}`
		)
		.replace(
			STAR_MISSION,
			(_, mission: string, end: string) =>
				`${classClearMissionName(mission)}${end}`
		);
}

/** The name of what a `buy:` entry bought. */
export function boughtName(key: string): string {
	const id = key.slice("buy:".length).replace(BOUGHT_AGAIN, "");
	const itemId = id.replace(BOUGHT_SPELL, "");
	return (
		cosmeticItem(id)?.name ??
		SPELL_SHOP_ITEMS.find((item) => item.id === itemId)?.label ??
		itemId
	);
}
