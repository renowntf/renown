// The trading part of the mock API. Everything is example data kept in
// memory: it is gone when the mock stops.
//
// The other mercs are bots, so one person can try every screen:
//   - a trade offer sent to a bot is answered about 12 seconds later;
//   - a live trade with an online bot runs by itself: the bot comes to the
//     counter, puts tokens down, readies up after you and confirms after you.
//
// To trade live between two real browser windows, give the second one a user
// agent that contains "MockUser/2": it is then signed in as Example Demo.
//
//   MOCK_TRADES=closed    answer 404, as an API from before trading does
//   MOCK_TRADES=blocked   the merc has not played enough to trade yet

import type {
	LiveTrade,
	LiveTradeStatus,
	TradeBoard,
	TradeOffer,
	TradeOfferStatus,
	TradePartnerSource,
	TradePlayer,
	TradeStack,
	TradeTokens,
} from "../packages/game-data/src/index";
import {
	checkTradeSide,
	LIVE_TRADE_INVITE_SECONDS,
	normalizeStacks,
	parseTradeItemId,
	parseTradeStacks,
	settleTrade,
	stackTotal,
	TRADE_CHAT_MAX,
	TRADE_MESSAGE_MAX,
	TRADE_OFFER_DAYS,
	tradableStacks,
} from "../packages/game-data/src/index";

export const MOCK_USER_ID = "example-user";
export const MOCK_SECOND_USER_ID = "example-user-2";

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

interface Merc {
	bot: boolean;
	displayName: string;
	id: string;
	lastSeen: number;
	online: boolean;
	seasonLevel: number;
	source: TradePartnerSource;
	tokens: Record<string, number>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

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
		bot,
		displayName,
		id,
		lastSeen: 0,
		online,
		seasonLevel,
		source,
		tokens,
	};
}

const MERCS = new Map<string, Merc>(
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

function isOnline(player: Merc): boolean {
	return player.bot ? player.online : Date.now() - player.lastSeen < 90_000;
}

function playerOf(player: Merc): TradePlayer {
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

/** The tokens of an example merc, for the profile the mock sends. */
export function mockTradeTokens(userId: string): TradeTokens {
	return MERCS.get(userId)?.tokens ?? {};
}

// ---------- Trade offers ----------

interface Offer {
	closedAt: number | null;
	counterOf: string | null;
	createdAt: number;
	from: string;
	/** What `to` hands over. */
	get: readonly TradeStack[];
	/** What `from` hands over. */
	give: readonly TradeStack[];
	id: string;
	message: string;
	number: number;
	status: TradeOfferStatus;
	to: string;
}

let offerNumber = 37;
const OFFERS: Offer[] = [];

function stack(key: string, count: number): TradeStack {
	return { count, itemId: `token:${key}` };
}

function addOffer(
	from: string,
	to: string,
	give: readonly TradeStack[],
	get: readonly TradeStack[],
	message: string,
	ago: number,
	status: TradeOfferStatus = "open",
	counterOf: string | null = null
): Offer {
	offerNumber += 1;
	const offer: Offer = {
		closedAt: status === "open" ? null : Date.now() - ago / 2,
		counterOf,
		createdAt: Date.now() - ago,
		from,
		get: normalizeStacks(get),
		give: normalizeStacks(give),
		id: `offer-${offerNumber}`,
		message,
		number: offerNumber,
		status,
		to,
	};
	OFFERS.unshift(offer);
	return offer;
}

addOffer(
	"example-spy",
	MOCK_USER_ID,
	[stack("class:freelance:spy", 2)],
	[stack("class:mercenary:medic", 1)],
	"",
	16 * DAY,
	"expired"
);
addOffer(
	MOCK_USER_ID,
	"example-heavy",
	[stack("class:freelance:heavy", 4)],
	[stack("class:elite:heavy", 1)],
	"Worth a try.",
	5 * DAY,
	"declined"
);
addOffer(
	"example-scout",
	MOCK_USER_ID,
	[stack("weapon:freelance:primary", 5)],
	[stack("class:freelance:scout", 5)],
	"Scout tokens for primaries, one for one.",
	3 * DAY,
	"accepted"
);
addOffer(
	MOCK_USER_ID,
	"example-engie",
	[stack("weapon:freelance:melee", 3)],
	[stack("class:mercenary:engineer", 1)],
	"Three wrench tokens for your spare Engineer one?",
	26 * HOUR
);
addOffer(
	"example-medic",
	MOCK_USER_ID,
	[],
	[stack("class:commando:medic", 1)],
	"Can I have your Commando Medic token? I am one short of an Elite.",
	5 * HOUR
);
addOffer(
	"example-heavy",
	MOCK_USER_ID,
	[stack("weapon:mercenary:primary", 2), stack("class:mercenary:soldier", 1)],
	[stack("class:freelance:soldier", 8), stack("class:freelance:heavy", 4)],
	"Need Freelance tokens to craft up. Fair?",
	2 * HOUR
);

function expiresAt(offer: Offer): number {
	return offer.createdAt + TRADE_OFFER_DAYS * DAY;
}

function offerFor(offer: Offer, viewer: string): TradeOffer | null {
	const incoming = offer.to === viewer;
	const other = MERCS.get(incoming ? offer.from : offer.to);
	if (!(other && (incoming || offer.from === viewer))) {
		return null;
	}
	return {
		closedAt: offer.closedAt ? new Date(offer.closedAt).toISOString() : null,
		counterOf: offer.counterOf,
		createdAt: new Date(offer.createdAt).toISOString(),
		expiresAt: new Date(expiresAt(offer)).toISOString(),
		id: offer.id,
		incoming,
		message: offer.message,
		number: offer.number,
		partner: playerOf(other),
		status: offer.status,
		theirItems: incoming ? offer.give : offer.get,
		yourItems: incoming ? offer.get : offer.give,
	};
}

/** A token is worth more the higher its tier, by the crafting rates. */
function worth(stacks: readonly TradeStack[]): number {
	const rates = { commando: 200, elite: 1000, freelance: 1, mercenary: 20 };
	return stacks.reduce(
		(total, entry) =>
			total +
			entry.count *
				(rates[parseTradeItemId(entry.itemId)?.tier ?? "freelance"] ?? 1),
		0
	);
}

function closeOffer(offer: Offer, status: TradeOfferStatus) {
	offer.status = status;
	offer.closedAt = Date.now();
}

/** Swaps the items of an offer. False when a side no longer holds them. */
function settleOffer(offer: Offer): boolean {
	const from = MERCS.get(offer.from);
	const to = MERCS.get(offer.to);
	const done =
		from && to
			? settleTrade(from.tokens, to.tokens, offer.give, offer.get)
			: null;
	if (!(from && to && done)) {
		closeOffer(offer, "failed");
		return false;
	}
	from.tokens = { ...done.first };
	to.tokens = { ...done.second };
	closeOffer(offer, "accepted");
	return true;
}

/** A bot answers an offer: it takes a fair one and turns down the rest. */
function botAnswers(offer: Offer) {
	setTimeout(() => {
		if (offer.status !== "open") {
			return;
		}
		if (worth(offer.give) >= worth(offer.get)) {
			settleOffer(offer);
		} else {
			closeOffer(offer, "declined");
		}
	}, 12_000);
}

// ---------- Live trades ----------

interface Side {
	confirmed: boolean;
	items: readonly TradeStack[];
	present: boolean;
	ready: boolean;
}

interface Live {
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

const LIVES = new Map<string, Live>();
let liveNumber = 0;
let lineNumber = 0;

function emptySide(present: boolean): Side {
	return { confirmed: false, items: [], present, ready: false };
}

function otherOf(live: Live, viewer: string): string {
	return live.players[0] === viewer ? live.players[1] : live.players[0];
}

function touch(live: Live) {
	live.rev += 1;
	live.touchedAt = Date.now();
}

function say(live: Live, from: string | null, text: string) {
	lineNumber += 1;
	live.chat.push({ at: Date.now(), from, id: `line-${lineNumber}`, text });
	touch(live);
}

function unready(live: Live) {
	for (const side of Object.values(live.sides)) {
		side.ready = false;
		side.confirmed = false;
	}
}

function closeLive(live: Live, status: LiveTradeStatus, note: string | null) {
	if (live.closedAt) {
		return;
	}
	live.status = status;
	live.note = note;
	live.closedAt = Date.now();
	touch(live);
}

function liveFor(live: Live, viewer: string): LiveTrade | null {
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

function itemsLine(count: number): string {
	return `${count} token${count === 1 ? "" : "s"}`;
}

function settleLive(live: Live) {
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

const BOT_LINES = [
	"Sounds fair to me.",
	"Ready when you are.",
	"Put one more down and it is a deal.",
	"Good trade. See you on the field.",
];

/** The bot's part of a live trade, checked a few times a second. */
function runBot(live: Live, botId: string, humanId: string) {
	const bot = MERCS.get(botId);
	const mine = live.sides[botId];
	const theirs = live.sides[humanId];
	if (!(bot && mine && theirs)) {
		return;
	}
	const joinAt = live.startedAt + 1800;
	let placed = false;
	let greeted = false;
	let answered = 0;
	const timer = setInterval(() => {
		const now = Date.now();
		if (live.closedAt) {
			clearInterval(timer);
			return;
		}
		if (live.status === "waiting") {
			if (now >= joinAt) {
				mine.present = true;
				live.status = "open";
				say(live, null, `${bot.displayName} came to the counter.`);
			}
			return;
		}
		if (!greeted && now >= joinAt + 900) {
			greeted = true;
			say(live, botId, "Hey. What do you need?");
			return;
		}
		if (!placed && now >= joinAt + 3200) {
			placed = true;
			const picks = tradableStacks(bot.tokens).slice(0, 2);
			mine.items = picks.map((pick, index) => ({
				count: index === 0 ? 1 : Math.min(2, pick.count),
				itemId: pick.itemId,
			}));
			unready(live);
			say(
				live,
				null,
				`${bot.displayName} put down ${itemsLine(stackTotal(mine.items))}.`
			);
			return;
		}
		const lines = live.chat.filter((line) => line.from === humanId).length;
		if (lines > answered && now - live.touchedAt > 1300) {
			answered = lines;
			say(live, botId, BOT_LINES[(lines - 1) % BOT_LINES.length] ?? "Deal.");
			return;
		}
		if (!placed || now - live.touchedAt < 1600) {
			return;
		}
		if (theirs.ready && !mine.ready) {
			mine.ready = true;
			say(live, null, `${bot.displayName} is ready.`);
			return;
		}
		if (theirs.confirmed && mine.ready && !mine.confirmed) {
			mine.confirmed = true;
			touch(live);
			settleLive(live);
		}
	}, 400);
}

function expireLives() {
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

function openLiveOf(userId: string): Live | undefined {
	return [...LIVES.values()].find(
		(live) =>
			!live.closedAt &&
			live.players.includes(userId) &&
			live.sides[userId]?.present
	);
}

// ---------- Requests ----------

interface Answer {
	body: unknown;
	status: number;
}

function ok(body: unknown): Answer {
	return { body, status: 200 };
}

function refuse(error: string, status = 400): Answer {
	return { body: { error }, status };
}

const SIDE_PROBLEMS = {
	"not-held": "You no longer hold all of those tokens.",
	"not-tradable": "One of those items cannot be traded.",
	"too-many": "That is too many different items for one trade.",
} as const;

function board(user: Merc): TradeBoard {
	expireLives();
	return {
		blockedReason:
			mode === "blocked"
				? "Clear 3 missions to open the trading post. You have cleared 1."
				: null,
		inventory: tradableStacks(user.tokens),
		invites: [...LIVES.values()].flatMap((live) => {
			const host = MERCS.get(live.players[0]);
			return live.status === "waiting" && live.players[1] === user.id && host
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
		}),
		liveId: openLiveOf(user.id)?.id ?? null,
		offers: OFFERS.flatMap((offer) => {
			if (offer.status === "open" && Date.now() > expiresAt(offer)) {
				closeOffer(offer, "expired");
			}
			const view = offerFor(offer, user.id);
			return view ? [view] : [];
		}),
		playerId: user.id,
	};
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
	const value: unknown = await request.json().catch(() => null);
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

function makeOffer(user: Merc, body: Record<string, unknown>): Answer {
	const to = MERCS.get(String(body.to ?? ""));
	if (!to || to.id === user.id) {
		return refuse("That merc is not on Renown.", 404);
	}
	const give = parseTradeStacks(body.give);
	const get = parseTradeStacks(body.get);
	if (give.length + get.length === 0) {
		return refuse("Put at least one item in the offer.");
	}
	const problem =
		checkTradeSide(give, user.tokens) ??
		(checkTradeSide(get, to.tokens) === null ? null : ("their-side" as const));
	if (problem === "their-side") {
		return refuse(
			`${to.displayName} no longer holds all of those tokens.`,
			409
		);
	}
	if (problem) {
		return refuse(SIDE_PROBLEMS[problem], 409);
	}
	const counterOf = typeof body.counterOf === "string" ? body.counterOf : null;
	const answered = OFFERS.find(
		(entry) =>
			entry.id === counterOf && entry.to === user.id && entry.status === "open"
	);
	if (answered) {
		closeOffer(answered, "countered");
	}
	const offer = addOffer(
		user.id,
		to.id,
		give,
		get,
		String(body.message ?? "")
			.trim()
			.slice(0, TRADE_MESSAGE_MAX),
		0,
		"open",
		answered?.id ?? null
	);
	if (to.bot) {
		botAnswers(offer);
	}
	return ok({ offer: offerFor(offer, user.id) });
}

function answerOffer(user: Merc, id: string, action: string): Answer {
	const offer = OFFERS.find((entry) => entry.id === id);
	if (!(offer && (offer.to === user.id || offer.from === user.id))) {
		return refuse("That offer does not exist.", 404);
	}
	if (offer.status !== "open") {
		return refuse("That offer is closed already.", 409);
	}
	if (action === "cancel" && offer.from === user.id) {
		closeOffer(offer, "cancelled");
	} else if (action === "decline" && offer.to === user.id) {
		closeOffer(offer, "declined");
	} else if (action === "accept" && offer.to === user.id) {
		if (!settleOffer(offer)) {
			return {
				body: {
					error: "One of you no longer holds those tokens. Nothing was traded.",
					offer: offerFor(offer, user.id),
				},
				status: 409,
			};
		}
	} else {
		return refuse("You cannot do that with this offer.", 403);
	}
	return ok({ offer: offerFor(offer, user.id), tokens: user.tokens });
}

function startLive(user: Merc, body: Record<string, unknown>): Answer {
	const guest = MERCS.get(String(body.with ?? ""));
	if (!guest || guest.id === user.id) {
		return refuse("That merc is not on Renown.", 404);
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
	liveNumber += 1;
	const live: Live = {
		chat: [],
		closedAt: null,
		id: `live-${liveNumber}`,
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

async function liveRequest(
	user: Merc,
	live: Live,
	action: string,
	request: Request,
	searchParams: URLSearchParams
): Promise<Answer> {
	const mine = live.sides[user.id];
	const other = MERCS.get(otherOf(live, user.id));
	const theirs = other ? live.sides[other.id] : undefined;
	if (!(mine && other && theirs)) {
		return refuse("That trade does not exist.", 404);
	}
	const view = () => ok({ tokens: user.tokens, trade: liveFor(live, user.id) });
	if (request.method === "GET") {
		expireLives();
		return Number(searchParams.get("rev")) === live.rev
			? ok({ rev: live.rev })
			: view();
	}
	const body = await bodyOf(request);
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
		const problem = checkTradeSide(items, user.tokens);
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

/**
 * Answers a request under /api/renown/trades. Null for any other path, and
 * for every path while the mock stands in for an API without trading.
 */
export async function handleMockTrades(
	request: Request,
	userId: string | null
): Promise<Answer | null> {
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
		const query = (searchParams.get("q") ?? "").trim().toLowerCase();
		const partners = [...MERCS.values()]
			.filter(
				(entry) =>
					entry.id !== user.id &&
					(entry.bot || entry.lastSeen > 0) &&
					(query
						? entry.displayName.toLowerCase().includes(query)
						: entry.source !== "search")
			)
			.map((entry) => ({ ...playerOf(entry), source: entry.source }));
		return ok({ partners });
	}
	if (first === "inventory" && !post) {
		const owner = MERCS.get(second);
		return owner
			? ok({ items: tradableStacks(owner.tokens), player: playerOf(owner) })
			: refuse("That merc is not on Renown.", 404);
	}
	if (mode === "blocked" && post) {
		return refuse("You cannot trade yet.", 403);
	}
	if (first === "offers" && post) {
		return second
			? answerOffer(user, second, third)
			: makeOffer(user, await bodyOf(request));
	}
	if (first === "live") {
		if (!second) {
			return post
				? startLive(user, await bodyOf(request))
				: refuse("Not in the mock API", 404);
		}
		const live = LIVES.get(second);
		return live?.players.includes(user.id)
			? liveRequest(user, live, third, request, searchParams)
			: refuse("That trade does not exist.", 404);
	}
	return refuse("Not in the mock API", 404);
}
