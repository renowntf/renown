// Live trades in the trading mock (see dev-mock-trades.ts): the trades kept
// in memory, how each merc sees one, the chat, and settling or closing one.
// The requests that change a live trade are in dev-mock-trades-live-requests.ts
// and the bot that trades by itself in dev-mock-trades-live-bot.ts.

import type {
	LiveTrade,
	LiveTradeStatus,
	TradeStack,
} from "../packages/game-data/src/index";
import {
	LIVE_TRADE_INVITE_SECONDS,
	settleTrade,
} from "../packages/game-data/src/index";
import { MERCS, playerOf } from "./dev-mock-trades-players";

export interface Side {
	confirmed: boolean;
	items: readonly TradeStack[];
	present: boolean;
	ready: boolean;
}

export interface Live {
	chat: { at: number; from: string | null; id: string; text: string }[];
	closedAt: number | null;
	id: string;
	note: string | null;
	players: readonly [string, string];
	rev: number;
	sides: Record<string, Side>;
	startedAt: number;
	status: LiveTradeStatus;
	touchedAt: number;
}

export const LIVES = new Map<string, Live>();
let liveNumber = 0;
let lineNumber = 0;

/** The id of the next live trade. */
export function nextLiveId(): string {
	liveNumber += 1;
	return `live-${liveNumber}`;
}

export function emptySide(present: boolean): Side {
	return { confirmed: false, items: [], present, ready: false };
}

export function otherOf(live: Live, viewer: string): string {
	return live.players[0] === viewer ? live.players[1] : live.players[0];
}

export function touch(live: Live) {
	live.rev += 1;
	live.touchedAt = Date.now();
}

/** A chat line; `from` null is a line of the counter itself. */
export function say(live: Live, from: string | null, text: string) {
	lineNumber += 1;
	live.chat.push({ at: Date.now(), from, id: `line-${lineNumber}`, text });
	touch(live);
}

export function unready(live: Live) {
	for (const side of Object.values(live.sides)) {
		side.ready = false;
		side.confirmed = false;
	}
}

export function closeLive(
	live: Live,
	status: LiveTradeStatus,
	note: string | null
) {
	if (live.closedAt) {
		return;
	}
	live.status = status;
	live.note = note;
	live.closedAt = Date.now();
	touch(live);
}

export function liveFor(live: Live, viewer: string): LiveTrade | null {
	const other = MERCS.get(otherOf(live, viewer));
	const you = live.sides[viewer];
	const them = other ? live.sides[other.id] : undefined;
	if (!(other && you && them)) {
		return null;
	}
	return {
		chat: live.chat.slice(-60).map((line) => ({
			at: new Date(line.at).toISOString(),
			id: line.id,
			mine: line.from === viewer,
			system: line.from === null,
			text: line.text,
		})),
		closedAt: live.closedAt ? new Date(live.closedAt).toISOString() : null,
		id: live.id,
		note: live.note,
		partner: playerOf(other),
		rev: live.rev,
		startedAt: new Date(live.startedAt).toISOString(),
		status: live.status,
		them,
		you,
	};
}

export function itemsLine(count: number): string {
	return `${count} token${count === 1 ? "" : "s"}`;
}

/** Swaps what both sides put down, or fails when a side no longer holds it. */
export function settleLive(live: Live) {
	const [firstId, secondId] = live.players;
	const first = MERCS.get(firstId);
	const second = MERCS.get(secondId);
	const done =
		first && second
			? settleTrade(
					first.tokens,
					second.tokens,
					live.sides[firstId]?.items ?? [],
					live.sides[secondId]?.items ?? []
				)
			: null;
	if (!(first && second && done)) {
		closeLive(
			live,
			"failed",
			"One of you no longer holds those tokens. Nothing was traded."
		);
		return;
	}
	first.tokens = { ...done.first };
	second.tokens = { ...done.second };
	say(live, null, "Trade complete.");
	closeLive(live, "complete", null);
}

/** Closes the invites nobody came to the counter for in time. */
export function expireLives() {
	const now = Date.now();
	for (const live of LIVES.values()) {
		if (live.closedAt) {
			continue;
		}
		if (
			live.status === "waiting" &&
			now - live.startedAt > LIVE_TRADE_INVITE_SECONDS * 1000
		) {
			const guest = MERCS.get(live.players[1]);
			closeLive(
				live,
				"expired",
				`${guest?.displayName ?? "The other merc"} did not come to the counter.`
			);
		}
	}
}

/** The live trade a merc stands at, if any. */
export function openLiveOf(userId: string): Live | undefined {
	return [...LIVES.values()].find(
		(live) =>
			!live.closedAt &&
			live.players.includes(userId) &&
			live.sides[userId]?.present
	);
}

/** The live trades a merc is invited to and has not come to yet. */
export function invitesOf(userId: string) {
	return [...LIVES.values()].flatMap((live) => {
		const host = MERCS.get(live.players[0]);
		return live.status === "waiting" && live.players[1] === userId && host
			? [
					{
						expiresAt: new Date(
							live.startedAt + LIVE_TRADE_INVITE_SECONDS * 1000
						).toISOString(),
						id: live.id,
						partner: playerOf(host),
					},
				]
			: [];
	});
}
