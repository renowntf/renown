// The requests of a live trade in the trading mock (see dev-mock-trades.ts):
// starting one, and coming to the counter, chat, putting items down, ready,
// confirm and leaving. EXAMPLE DATA ONLY.

import {
	checkTradeSide,
	parseTradeStacks,
	TRADE_CHAT_MAX,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import {
	closeLive,
	emptySide,
	expireLives,
	LIVES,
	type Live,
	liveFor,
	nextLiveId,
	openLiveOf,
	otherOf,
	say,
	settleLive,
	touch,
	unready,
} from "./dev-mock-trades-live";
import { runBot } from "./dev-mock-trades-live-bot";
import {
	apart,
	isOnline,
	MERCS,
	type Merc,
	SIDE_PROBLEMS,
} from "./dev-mock-trades-players";

export function startLive(
	user: Merc,
	body: Record<string, unknown>
): MockAnswer {
	const guest = MERCS.get(String(body.with ?? ""));
	if (!guest || guest.id === user.id) {
		return refuse("That merc is not on Renown.", 404);
	}
	if (apart(user, guest)) {
		return refuse(`${guest.displayName} cannot trade right now.`, 409);
	}
	if (!isOnline(guest)) {
		return refuse(
			`${guest.displayName} is not online. Send a trade offer instead.`,
			409
		);
	}
	const running = openLiveOf(user.id);
	if (running) {
		return refuse("You are in a live trade already.", 409);
	}
	const live: Live = {
		chat: [],
		closedAt: null,
		id: nextLiveId(),
		note: null,
		players: [user.id, guest.id],
		rev: 1,
		sides: { [guest.id]: emptySide(false), [user.id]: emptySide(true) },
		startedAt: Date.now(),
		status: "waiting",
		touchedAt: Date.now(),
	};
	LIVES.set(live.id, live);
	if (guest.bot) {
		runBot(live, guest.id, user.id);
	}
	return ok({ trade: liveFor(live, user.id) });
}

export async function liveRequest(
	user: Merc,
	live: Live,
	action: string,
	request: Request,
	searchParams: URLSearchParams
): Promise<MockAnswer> {
	const mine = live.sides[user.id];
	const other = MERCS.get(otherOf(live, user.id));
	const theirs = other ? live.sides[other.id] : undefined;
	if (!(mine && other && theirs)) {
		return refuse("That trade does not exist.", 404);
	}
	const view = () => ok({ trade: liveFor(live, user.id) });
	if (request.method === "GET") {
		expireLives();
		return Number(searchParams.get("rev")) === live.rev
			? ok({ rev: live.rev })
			: view();
	}
	const body = await readJsonBody(request);
	if (live.closedAt) {
		return refuse("That trade is over.", 409);
	}
	if (action === "leave") {
		if (live.status === "waiting") {
			closeLive(
				live,
				"cancelled",
				live.players[1] === user.id
					? `${user.displayName} cannot trade right now.`
					: "The invite was withdrawn."
			);
			return view();
		}
		say(live, null, `${user.displayName} left the counter.`);
		closeLive(
			live,
			"cancelled",
			`${user.displayName} left the counter. Nothing was traded.`
		);
		return view();
	}
	if (action === "join") {
		if (live.status === "waiting" && live.players[1] === user.id) {
			mine.present = true;
			live.status = "open";
			say(live, null, `${user.displayName} came to the counter.`);
		}
		return view();
	}
	if (action === "chat") {
		const text = String(body.text ?? "")
			.trim()
			.slice(0, TRADE_CHAT_MAX);
		if (text) {
			say(live, user.id, text);
		}
		return view();
	}
	if (action === "items") {
		const items = parseTradeStacks(body.items);
		const problem = checkTradeSide(items, user.goods);
		if (problem) {
			return refuse(SIDE_PROBLEMS[problem], 409);
		}
		mine.items = items;
		unready(live);
		touch(live);
		return view();
	}
	// Ready and Make trade name the revision the merc looked at.
	if (Number(body.rev) !== live.rev) {
		return {
			body: {
				error: "The trade changed. Check both sides again.",
				trade: liveFor(live, user.id),
			},
			status: 409,
		};
	}
	if (action === "ready") {
		if (live.status !== "open") {
			return refuse(`${other.displayName} is not at the counter yet.`, 409);
		}
		if (mine.items.length + theirs.items.length === 0) {
			return refuse("Put at least one item down first.", 409);
		}
		mine.ready = body.ready === true;
		mine.confirmed = false;
		theirs.confirmed = false;
		say(
			live,
			null,
			`${user.displayName} is ${mine.ready ? "ready" : "no longer ready"}.`
		);
		return view();
	}
	if (action === "confirm") {
		if (!(mine.ready && theirs.ready)) {
			return refuse("Both of you must be ready first.", 409);
		}
		mine.confirmed = true;
		touch(live);
		if (theirs.confirmed) {
			settleLive(live);
		}
		return view();
	}
	return refuse("Not in the mock API", 404);
}
