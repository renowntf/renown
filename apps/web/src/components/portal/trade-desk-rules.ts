// Pure rules of the trade counter: how many items a click moves, how full a
// side may get, what each tray says and what the live counter asks of you.
// Shared by the counter (trade-desk.tsx) and the trading post (trading.tsx).

import type { LiveTrade, TradeStack } from "@renown/game-data";
import { TRADE_BARS_ID, TRADE_MAX_STACKS } from "@renown/game-data";
import { toast } from "sonner";

import { playSound } from "../sound";
import { TradeError } from "../use-trades";
import { countLine } from "./trade-parts";

/** Shift-click moves this many at once. */
export const MANY = 5;
export const SHELF_CELLS = 15;
export const TRAY_CELLS = 8;

export type TrayState =
	| "away"
	| "choosing"
	| "confirmed"
	| "left"
	| "plain"
	| "ready";

export const TRAY_STATES: Readonly<Record<TrayState, string>> = {
	away: "Not here yet",
	choosing: "Choosing",
	confirmed: "Confirmed",
	left: "Away",
	plain: "",
	ready: "Ready",
};

/** What a failed trade call tells the merc. */
export function problemOf(error: unknown): string {
	return error instanceof TradeError
		? error.message
		: "No connection to the trading post.";
}

/** A fetch that was called off on purpose, not one that failed. */
export function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === "AbortError";
}

/** "2 items for 1 item": the two sides of a trade in one line. */
export function swapLine(
	give: readonly TradeStack[],
	get: readonly TradeStack[]
): string {
	return `${countLine(give)} for ${countLine(get)}`;
}

export function heldOf(
	held: readonly TradeStack[] | null,
	itemId: string
): number {
	return held?.find((stack) => stack.itemId === itemId)?.count ?? 0;
}

/** How many a press on a tray takes back. Bars go back all at once. */
export function takenBack(itemId: string, many: boolean): number {
	if (itemId === TRADE_BARS_ID) {
		return Number.POSITIVE_INFINITY;
	}
	return many ? MANY : 1;
}

/** Refuses a seventeenth different item, with a word about why. */
export function hasRoom(side: readonly TradeStack[], itemId: string): boolean {
	if (
		side.length < TRADE_MAX_STACKS ||
		side.some((stack) => stack.itemId === itemId)
	) {
		return true;
	}
	playSound("locked");
	toast.error(`One side holds ${TRADE_MAX_STACKS} different items at most.`);
	return false;
}

export function sideKey(stacks: readonly TradeStack[]): string {
	return stacks.map((stack) => `${stack.itemId}x${stack.count}`).join(",");
}

export function trayState(
	side: LiveTrade["you"],
	status: LiveTrade["status"]
): TrayState {
	if (side.confirmed) {
		return "confirmed";
	}
	// Came to the counter and went: it closed the page, or lost its network.
	if (status === "open" && !side.present) {
		return "left";
	}
	if (side.ready) {
		return "ready";
	}
	return side.present || status !== "waiting" ? "choosing" : "away";
}

/** What the counter says under the trays, and what the big button does. */
export function liveStep(trade: LiveTrade, locked: boolean, bare: boolean) {
	const name = trade.partner.displayName;
	if (trade.status === "waiting") {
		return {
			line: `Waiting for ${name} to come to the counter.`,
			step: "wait" as const,
		};
	}
	const away = trayState(trade.them, trade.status) === "left";
	const gone = `${name} is away from the counter.`;
	if (trade.you.confirmed) {
		return {
			line: away
				? `${gone} The trade waits for them to confirm.`
				: `Waiting for ${name} to confirm.`,
			step: "sent" as const,
		};
	}
	if (trade.you.ready && trade.them.ready) {
		return {
			line: away
				? `${gone} Check both sides one last time: a trade cannot be undone.`
				: "Both ready. Check both sides one last time: a trade cannot be undone.",
			step: "confirm" as const,
		};
	}
	if (trade.you.ready) {
		return {
			line: away
				? `${gone} The trade waits for them to ready up.`
				: `Waiting for ${name} to ready up.`,
			step: "hold" as const,
		};
	}
	if (locked) {
		return {
			line: `${name} changed their side. Look at it before you ready up.`,
			step: "locked" as const,
		};
	}
	if (bare) {
		return {
			line: away
				? `${gone} The trade waits for them.`
				: "Press an item in your backpack, or type your bars, to put them on your side.",
			step: "bare" as const,
		};
	}
	if (away) {
		return {
			line: `${gone} The trade waits for them.`,
			step: "ready" as const,
		};
	}
	return {
		line: trade.them.ready
			? `${name} is ready. Ready up when both sides look right.`
			: "Ready up when both sides look right.",
		step: "ready" as const,
	};
}

export type LiveStep = ReturnType<typeof liveStep>["step"];

/** The counter's answers stopped coming. */
export const LOST_LINE = "No connection to the trading post. Trying again.";

/** The line under the trays. What the counter refused stands over the next
 * step, but never over a change on the other side. */
export function counterLine({
	line,
	lost,
	problem,
	step,
}: {
	line: string;
	lost: boolean;
	problem: string | null;
	step: LiveStep;
}): string {
	if (lost) {
		return LOST_LINE;
	}
	return step === "locked" ? line : (problem ?? line);
}

/** What stays in the chat box once the line is answered. A line that was
 * refused or did not get through stays, and so do words typed meanwhile. */
export function draftAfter(draft: string, sent: string, went: boolean): string {
	return went && draft.trim() === sent ? "" : draft;
}
