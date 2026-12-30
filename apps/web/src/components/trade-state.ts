// Pure rules for the answers of the trade API: whose board is on screen, what
// waits on it, and when an old word at the counter is over. The requests are
// in use-trades.ts.

import type { LiveTrade, TradeBoard, TradeOffer } from "@renown/game-data";

export type TradeBoardStatus =
	/** Trading is switched off. */
	"closed" | "error" | "loading" | "ready";

/** The last board, and the merc it was asked for. */
export interface KeptBoard {
	board: TradeBoard | null;
	playerId: string | null;
	status: TradeBoardStatus;
}

export const NO_BOARD: KeptBoard = {
	board: null,
	playerId: null,
	status: "loading",
};

export type BoardAnswer =
	| { board: TradeBoard; kind: "board" }
	| { kind: "closed" }
	| { kind: "failed" };

/** What is kept after an answer. A failed request keeps the last board, but
 * only for the merc it belongs to. */
export function keepBoard(
	kept: KeptBoard,
	playerId: string,
	answer: BoardAnswer
): KeptBoard {
	if (answer.kind === "board") {
		return { board: answer.board, playerId, status: "ready" };
	}
	if (answer.kind === "closed") {
		return { board: null, playerId, status: "closed" };
	}
	return kept.playerId === playerId && kept.status === "ready"
		? kept
		: { board: null, playerId, status: "error" };
}

/** The kept board for the merc on screen: never somebody else's. */
export function shownBoard(
	kept: KeptBoard,
	playerId: string | null
): Pick<KeptBoard, "board" | "status"> {
	const { board, status } =
		playerId !== null && kept.playerId === playerId ? kept : NO_BOARD;
	return { board, status };
}

/** The offers and invites that wait for an answer of yours. */
export function waitingTrades(board: TradeBoard | null): number {
	if (!board) {
		return 0;
	}
	const open = board.offers.filter(
		(offer) => offer.incoming && offer.status === "open"
	);
	return board.invites.length + open.length;
}

/** Your sent offers that were accepted since the board before. The first
 * board of a merc has nothing before it, so it tells of none. */
export function offersTaken(
	before: TradeBoard | null,
	board: TradeBoard
): readonly TradeOffer[] {
	if (before?.playerId !== board.playerId) {
		return [];
	}
	const known = new Set(
		before.offers
			.filter((offer) => offer.status === "accepted")
			.map((offer) => offer.id)
	);
	return board.offers.filter(
		(offer) =>
			!offer.incoming && offer.status === "accepted" && !known.has(offer.id)
	);
}

/** Whether the counter now says something else about the other merc. What it
 * refused before that is old. */
export function otherSideMoved(
	before: LiveTrade | null,
	next: LiveTrade
): boolean {
	return (
		before !== null &&
		(before.status !== next.status ||
			JSON.stringify(before.them) !== JSON.stringify(next.them))
	);
}

/** Tries until one goes through, with a pause between two tries. Answers how
 * to stop it. */
export function tryUntilDone(
	attempt: () => Promise<boolean>,
	pauseMs: number,
	tries: number
): () => void {
	let left = tries;
	let stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	async function go() {
		left -= 1;
		const done = await attempt();
		if (!(done || stopped) && left > 0) {
			timer = setTimeout(go, pauseMs);
		}
	}
	void go();
	return () => {
		stopped = true;
		clearTimeout(timer);
	};
}
