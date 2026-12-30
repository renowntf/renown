import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	formatBars,
	HISTORY_PAGE,
	type HistoryLine,
	isTradableCosmetic,
	parseAccountHistory,
	TRADE_BARS_ID,
	type TradeStack,
	tradeItemOf,
} from "@renown/game-data";
import { ACCOUNT_LEDGER, ACCOUNT_MARKS } from "./account-history/ledger";
import {
	ada,
	admin,
	ben,
	database,
	downCollections,
	mod,
	noSteam,
	request,
	START,
	send,
	signIn,
	useChatRoutes,
} from "./chat-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";

// Reading a merc's account history: what each record says, the filters, the
// pages, and who may see it. Example data only.

useChatRoutes();

const OWN = "/api/renown/account/history";
const staffPath = (steamId: string) =>
	`/api/renown/admin/players/${steamId}/history`;
const at = (minutes: number) => new Date(START + minutes * 60_000);

async function read(query = "", path = OWN) {
	const response = await request(`${path}${query}`);
	expect(response.status).toBe(200);
	expect(response.headers.get("cache-control")).toContain("no-store");
	const history = parseAccountHistory(await response.json());
	if (!history) {
		throw new Error("The history has the wrong shape");
	}
	return history;
}

const status = async (path: string) => (await request(path)).status;
const told = (lines: readonly HistoryLine[]) =>
	lines.map(({ amount, name, reason, source }) => [
		amount,
		name,
		reason,
		source,
	]);

function bars(key: string, amount: number, reason: string, minutes: number) {
	return {
		_id: `${ada.steamId}:${key}`,
		amount,
		applied: true,
		at: at(minutes),
		key,
		reason,
		steamId: ada.steamId,
	};
}

/** One record of each kind, a minute apart. */
function seedRecords(): void {
	database.seed(ACCOUNT_MARKS, [{ _id: "start", at: at(-60) }]);
	database.seed(ACCOUNT_LEDGER, [
		{
			_id: "example-xp",
			amount: 120,
			at: at(1),
			kind: "xp",
			name: "XP",
			reason: "Played on Decoy",
			source: "teufort-01",
			steamId: ada.steamId,
		},
		{
			_id: "example-token",
			amount: -1,
			at: at(2),
			kind: "tokens",
			name: "Heavy Token",
			reason: "Used on Decoy",
			source: "teufort-01",
			steamId: ada.steamId,
		},
	]);
	database.seed("renown_bar_ledger", [
		bars("gold-bar:missions-chicago:1", 2, "Gold bar", 3),
		bars("grant:example", 10, `${formatBars(10)} (daily-duty)`, 4),
		{ ...bars("wave:teufort-01:run:1", 1, "Not paid yet", 5), applied: false },
	]);
	database.seed("renown_xp_grants", [
		{
			_id: "duty:example",
			createdAt: at(6),
			label: "Daily duty, day 1",
			paidAt: null,
			source: "daily-duty",
			steamId: ada.steamId,
			xp: 75,
		},
	]);
	database.seed("renown_contract_payouts", [
		{
			_id: "example-paid",
			announcedAt: at(7),
			contractId: "example",
			steamId: ada.steamId,
			title: "Example contract",
			xp: 300,
		},
		{
			_id: "example-open",
			announcedAt: null,
			contractId: "example-two",
			steamId: ada.steamId,
			title: "Not paid yet",
			xp: 300,
		},
	]);
	database.seed("renown_reward_grants", [
		{
			_id: "example-hat",
			at: at(8),
			bars: 0,
			itemId: "hat-party-hat",
			kind: "avatar_hat",
			label: "Party Hat",
			source: "tf-birthday",
			steamId: ada.steamId,
		},
		{
			_id: "example-bars",
			at: at(9),
			bars: 10,
			itemId: "australium-bars",
			kind: "bars",
			label: formatBars(10),
			source: "daily-duty",
			steamId: ada.steamId,
		},
	]);
}

describe("the lines", () => {
	test("every record is one line, newest first, with its source", async () => {
		seedRecords();
		signIn(ada);
		const history = await read();
		expect(told(history.lines)).toEqual([
			[1, "Party Hat", "Team Fortress birthday", "Team Fortress birthday"],
			[300, "XP", "Contract: Example contract", "Contracts"],
			[75, "XP", "Daily duty, day 1", "Daily duty"],
			[10, "Australium bars", "Daily duty", "Daily duty"],
			[2, "Australium bars", "Gold bar", "missions-sg"],
			[-1, "Heavy Token", "Used on Decoy", "teufort-01"],
			[120, "XP", "Played on Decoy", "teufort-01"],
		]);
		expect(history.next).toBeNull();
		expect(history.since).toBe(at(-60).toISOString());
	});

	test("a purchase shows the bars that went and the item that came", async () => {
		const item = COSMETIC_CATALOG.find(
			(entry) =>
				entry.source.kind === "bars" && !(entry.consumable || entry.requires)
		);
		if (item?.source.kind !== "bars") {
			throw new Error("The Store sells nothing");
		}
		database.seed("renown_cosmetics", [
			{
				_id: ada.steamId,
				bars: 5000,
				createdAt: at(0),
				creditCount: 0,
				credited: [],
				equipped: {},
				owned: [],
				updatedAt: at(0),
			},
		]);
		signIn(ada);
		const buy = () =>
			send(
				"POST",
				"/api/renown/cosmetics/buy",
				{ itemId: item.id },
				{ origin: TEST_ORIGIN }
			);
		expect((await buy()).response.status).toBe(200);
		await buy();
		const bought = (line: HistoryLine) => line.source === "Store";
		const history = await read();
		expect(told(history.lines.filter(bought))).toEqual([
			[-item.source.bars, "Australium bars", `Bought ${item.name}`, "Store"],
			[1, item.name, `Bought ${item.name}`, "Store"],
		]);
		const spent = await read("?way=spent");
		expect(told(spent.lines).map(([, name]) => name)).toEqual([
			"Australium bars",
		]);
	});

	test("the filters pick a kind and a way", async () => {
		seedRecords();
		signIn(ada);
		const kinds = async (query: string) =>
			(await read(query)).lines.map((line) => line.kind);
		expect(await kinds("?kind=xp")).toEqual(["xp", "xp", "xp"]);
		expect(await kinds("?kind=bars")).toEqual(["bars", "bars"]);
		expect(await kinds("?kind=items")).toEqual(["items"]);
		expect(await kinds("?kind=tokens&way=gained")).toEqual([]);
		expect(await kinds("?way=spent")).toEqual(["tokens"]);
		expect(await status(`${OWN}?kind=dollars`)).toBe(400);
	});
});

describe("the pages", () => {
	test("show every line once, also those of one moment", async () => {
		const rows = Array.from({ length: 95 }, (_, index) =>
			// Three records a minute, so a page ends inside a moment.
			bars(`order:example:${index}`, 1, "Example", Math.floor(index / 3))
		);
		database.seed("renown_bar_ledger", rows);
		database.seed("renown_xp_grants", [
			{
				_id: "duty:example",
				createdAt: at(10),
				label: "Daily duty, day 1",
				source: "daily-duty",
				steamId: ada.steamId,
				xp: 75,
			},
		]);
		signIn(ada);
		const seen: HistoryLine[] = [];
		const sizes: number[] = [];
		let query = "";
		for (let page = 0; page < 5; page++) {
			const history = await read(query);
			seen.push(...history.lines);
			sizes.push(history.lines.length);
			if (!history.next) {
				break;
			}
			query = `?before=${encodeURIComponent(history.next)}`;
		}
		expect(sizes).toEqual([HISTORY_PAGE, HISTORY_PAGE, 16]);
		expect(new Set(seen.map((line) => line.id)).size).toBe(96);
		const times = seen.map((line) => line.at);
		expect(times).toEqual([...times].sort().reverse());
	});

	test("a trade with nothing to tell takes no place on the page", async () => {
		const item = COSMETIC_CATALOG.find(isTradableCosmetic);
		if (!item) {
			throw new Error("The Store sells nothing to trade");
		}
		const thing: TradeStack = { count: 1, itemId: tradeItemOf(item.id) };
		const price: TradeStack = { count: 50, itemId: TRADE_BARS_ID };
		const trade = (minutes: number, gave: TradeStack[], got: TradeStack[]) => ({
			_id: `example-${minutes}:${ada.steamId}`,
			at: at(minutes),
			gave,
			got,
			partner: ben.steamId,
			partnerName: ben.name,
			reversal: false,
			steamId: ada.steamId,
			tradeId: `example-${minutes}`,
		});
		const many = Array.from({ length: HISTORY_PAGE + 5 }, (_, index) => index);
		database.seed("renown_trade_history", [
			trade(0, [], [thing]),
			// Newer: each gave the item for bars. Newest: only bars moved.
			...many.map((index) => trade(1 + index, [thing], [price])),
			...many.map((index) => trade(100 + index, [price], [])),
		]);
		signIn(ada);
		const gained = await read("?kind=items&way=gained");
		expect(gained.lines.map(({ amount, at: when }) => [amount, when])).toEqual([
			[1, at(0).toISOString()],
		]);
		expect(gained.next).toBeNull();
		for (const query of ["?kind=items&way=spent", "?kind=items"]) {
			const { lines, next } = await read(query);
			expect(lines).toHaveLength(HISTORY_PAGE);
			expect(next).not.toBeNull();
		}
	});

	test("a page that is not one is refused", async () => {
		signIn(ada);
		expect(await status(`${OWN}?before=yesterday`)).toBe(400);
	});
});

describe("who may read it", () => {
	test("a merc reads their own, and no other one's", async () => {
		seedRecords();
		signIn(ben);
		expect((await read()).lines).toEqual([]);
		expect(await status(staffPath(ada.steamId))).toBe(403);
	});

	test("a guest and an account without Steam read nothing", async () => {
		expect(await status(OWN)).toBe(401);
		expect([401, 403]).toContain(await status(staffPath(ada.steamId)));
		signIn(noSteam);
		expect(await status(OWN)).toBe(409);
	});

	test("staff who may open Players read any merc's", async () => {
		seedRecords();
		for (const [staff, role] of [
			[admin, "admin"],
			[mod, "mod"],
		] as const) {
			signIn(staff, role);
			const history = await read("?kind=xp", staffPath(ada.steamId));
			expect(history.lines).toHaveLength(3);
		}
		expect(await status(staffPath("someone"))).toBe(404);
	});

	test("an outage is told, not shown as an empty history", async () => {
		signIn(ada);
		downCollections.add("renown_bar_ledger");
		expect(await status(OWN)).toBe(503);
	});
});
