// The trading part of the mock API. Everything is example data kept in
// memory: it is gone when the mock stops.
//
// The other mercs are bots, so one person can try every screen:
//   - a trade offer sent to a bot is answered about 12 seconds later;
//   - a live trade with an online bot runs by itself: the bot comes to the
//     counter, puts items down, readies up after you and confirms after you.
//
// To trade live between two real browser windows, give the second one a user
// agent that contains "MockUser/2": it is then signed in as Example Demo.
//
//   MOCK_TRADES=closed    answer 404, as an API from before trading does
//   MOCK_TRADES=blocked   the merc has not played enough to trade yet
//
// The parts: dev-mock-trades-players.ts (the mercs and what they hold),
// dev-mock-trades-offers.ts (trade offers), dev-mock-trades-live.ts,
// dev-mock-trades-live-requests.ts and dev-mock-trades-live-bot.ts (live
// trades), dev-mock-trades-admin.ts (the control room's Trades page).

import type { TradeBoard } from "../packages/game-data/src/index";
import { TRADE_BARS_ID, tradableStacks } from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import {
	expireLives,
	invitesOf,
	LIVES,
	openLiveOf,
} from "./dev-mock-trades-live";
import { liveRequest, startLive } from "./dev-mock-trades-live-requests";
import {
	answerOffer,
	endOffersBetween,
	makeOffer,
	offersOf,
} from "./dev-mock-trades-offers";
import {
	apart,
	MERCS,
	type Merc,
	MOCK_SECOND_USER_ID,
	MOCK_USER_ID,
	playerOf,
} from "./dev-mock-trades-players";

export { handleMockAdminTrades } from "./dev-mock-trades-admin";
export {
	MOCK_SECOND_USER_ID,
	MOCK_USER_ID,
	mockTradeTokens,
} from "./dev-mock-trades-players";

type TradeMode = "blocked" | "closed" | "open";
let mode: TradeMode =
	process.env.MOCK_TRADES === "closed" || process.env.MOCK_TRADES === "blocked"
		? process.env.MOCK_TRADES
		: "open";

export function setMockTradeMode(next: string | null): TradeMode {
	mode = next === "closed" || next === "blocked" ? next : "open";
	return mode;
}

/** Which example merc a request comes from. */
export function mockTradeUser(request: Request): string {
	return request.headers.get("user-agent")?.includes("MockUser/2")
		? MOCK_SECOND_USER_ID
		: MOCK_USER_ID;
}

function board(user: Merc): TradeBoard {
	expireLives();
	return {
		blockedReason:
			mode === "blocked"
				? "Clear 3 missions to open the trading post. You have cleared 1."
				: null,
		blocks: [...user.blocked].flatMap((id) => {
			const other = MERCS.get(id);
			return other ? [playerOf(other)] : [];
		}),
		hidesGoods: user.hidesGoods,
		historyCut: false,
		inventory: tradableStacks(user.goods),
		invites: invitesOf(user.id),
		liveId: openLiveOf(user.id)?.id ?? null,
		offers: offersOf(user.id),
		playerId: user.id,
	};
}

/** The mercs to trade with: friends and squadmates, or a name search. */
function partners(user: Merc, searchParams: URLSearchParams) {
	const query = (searchParams.get("q") ?? "").trim().toLowerCase();
	return [...MERCS.values()]
		.filter(
			(entry) =>
				entry.id !== user.id &&
				!apart(user, entry) &&
				(entry.bot || entry.lastSeen > 0) &&
				(query
					? entry.displayName.toLowerCase().includes(query)
					: entry.source !== "search")
		)
		.map((entry) => ({ ...playerOf(entry), source: entry.source }));
}

/** What another merc has: bars only while they keep the rest private. */
function goodsOf(user: Merc, owner: Merc): MockAnswer {
	const hidden = owner.hidesGoods || apart(user, owner);
	return ok({
		hidden,
		items: tradableStacks(owner.goods).filter(
			({ itemId }) => !hidden || itemId === TRADE_BARS_ID
		),
		player: playerOf(owner),
	});
}

/** Blocks a merc or lets them in again, and ends their open offers. */
function block(user: Merc, body: Record<string, unknown>): MockAnswer {
	const other = MERCS.get(String(body.id ?? ""));
	if (!other || other.id === user.id) {
		return refuse("That merc is not on Renown.", 404);
	}
	if (body.blocked === true) {
		user.blocked.add(other.id);
		endOffersBetween(user, other);
	} else {
		user.blocked.delete(other.id);
	}
	return ok({ ok: true });
}

/**
 * Answers a request under /api/renown/trades. Null for any other path, and
 * for every path while the mock stands in for an API without trading.
 */
export async function handleMockTrades(
	request: Request,
	userId: string | null
): Promise<MockAnswer | null> {
	const { pathname, searchParams } = new URL(request.url);
	const base = "/api/renown/trades";
	if (!(pathname === base || pathname.startsWith(`${base}/`))) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not found", 404);
	}
	const user = userId ? MERCS.get(userId) : undefined;
	if (!user) {
		return refuse("Authentication required", 401);
	}
	user.lastSeen = Date.now();
	const [first = "", second = "", third = ""] = pathname
		.slice(base.length + 1)
		.split("/");
	const post = request.method === "POST";

	if (first === "" && !post) {
		return ok(board(user));
	}
	if (first === "partners" && !post) {
		return ok({ partners: partners(user, searchParams) });
	}
	if (first === "inventory" && !post) {
		const owner = MERCS.get(second);
		return owner
			? goodsOf(user, owner)
			: refuse("That merc is not on Renown.", 409);
	}
	if (first === "blocks" && post) {
		return block(user, await readJsonBody(request));
	}
	if (first === "choices" && post) {
		user.hidesGoods = (await readJsonBody(request)).hidesGoods === true;
		return ok({ ok: true });
	}
	if (first === "reports" && post) {
		return ok({ ok: true });
	}
	if (mode === "blocked" && post) {
		return refuse("You cannot trade yet.", 403);
	}
	if (first === "offers" && post) {
		return second
			? answerOffer(user, second, third)
			: makeOffer(user, await readJsonBody(request));
	}
	if (first === "live") {
		if (!second) {
			return post
				? startLive(user, await readJsonBody(request))
				: refuse("Not in the mock API", 404);
		}
		const live = LIVES.get(second);
		return live?.players.includes(user.id)
			? liveRequest(user, live, third, request, searchParams)
			: refuse("That trade does not exist.", 404);
	}
	return refuse("Not in the mock API", 404);
}
