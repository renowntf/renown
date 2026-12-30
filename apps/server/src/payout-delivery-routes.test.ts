import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";

import { XP_GRANTS } from "./birthday-records";
import { CONTRACT_PAYOUTS } from "./contract-payout-store";
import { PAYOUT_DELIVERIES } from "./payout-delivery-model";
import {
	database,
	defaultPayload,
	makePayload,
	postJson,
	resetRouteInvariants,
	syncToken,
	useRenownRoutes,
} from "./renown-routes-harness";
import { failingUpdatesWhile } from "./test-helpers/collection-faults";

// A sync answer's payouts, until the plugin says it paid them (#264).

useRenownRoutes();

const { steamId } = defaultPayload;
const HOME = "teufort-01";
const AWAY = "expeditions-01";

interface Answer {
	birthday: { grants: { label: string; xp: number }[] };
	contractXp: { id: string; period?: string; title: string; xp: number }[];
	payoutId?: string;
	retry: boolean;
}

/** The payout headers of a plugin: the ids it paid, and whether it holds. */
const paid = (...ids: string[]) => ({
	"X-Renown-Payouts": ids.join(",") || "none",
});
const holding = (...ids: string[]) => ({
	...paid(...ids),
	"X-Renown-Payouts-Hold": "1",
});

let sequence = 0;

function send(serverId: string, plugin: Record<string, string>) {
	sequence += 1;
	return postJson(
		"/api/renown/server-sync",
		{
			...makePayload({ contracts: [], sequence, serverId, stats: {} }),
			run: undefined,
		},
		{ authorization: `Bearer ${syncToken}`, ...plugin }
	);
}

async function sync(
	serverId: string,
	plugin: Record<string, string>
): Promise<Answer> {
	const response = await send(serverId, plugin);
	expect(response.status).toBe(202);
	return (await response.json()) as Answer;
}

/** A finished contract no game server has paid. It is in no sync any more. */
async function owe(id: string, xp: number): Promise<void> {
	await database.collection(CONTRACT_PAYOUTS).insertOne({
		_id: `${steamId}:${id}`,
		announcedAt: null,
		announcedBy: null,
		contractId: id,
		paidPeriod: "example",
		steamId,
		struckAt: new Date(Date.now() - xp),
		title: `Example ${id}`,
		xp,
	});
}

/** XP from the site (cake, daily duty, goals) no game server has paid. */
async function oweSiteXp(id: string, xp: number): Promise<void> {
	await database.collection(XP_GRANTS).insertOne({
		_id: `example:${id}`,
		createdAt: new Date(),
		label: `Example ${id}`,
		paidAt: null,
		paidBy: null,
		source: "example",
		steamId,
		xp,
	});
}

const EXAMPLE = [
	{ id: "one", period: "example", title: "Example one", xp: 300 },
];

describe("the payouts of a sync answer", () => {
	const plain = database.collection;
	const collections = spyOn(database, "collection");
	let broken = { isDown: () => false, name: "" };
	beforeEach(() => {
		resetRouteInvariants();
		broken = { isDown: () => false, name: "" };
		collections.mockImplementation((name) =>
			name === broken.name
				? failingUpdatesWhile(plain(name), () => broken.isDown())
				: plain(name)
		);
	});
	afterEach(() => {
		collections.mockImplementation(plain);
	});
	// The database is every test file's: the next one spies on it too.
	afterAll(() => {
		collections.mockRestore();
	});

	test("a lost answer is sent again under the same id until it is paid", async () => {
		await owe("one", 300);
		const lost = await sync(HOME, paid());
		expect(lost.contractXp).toEqual(EXAMPLE);
		expect(lost.payoutId).toMatch(/^[0-9a-f]{12}$/);
		// Something new waits until the first answer is settled.
		await owe("two", 200);
		const again = await sync(HOME, paid("0123456789ab"));
		expect(again.payoutId).toBe(lost.payoutId ?? "");
		expect(again.contractXp).toEqual(EXAMPLE);
		const next = await sync(HOME, paid(lost.payoutId ?? ""));
		expect(next.contractXp.map((payout) => payout.id)).toEqual(["two"]);
		expect(next.payoutId).not.toBe(lost.payoutId ?? "");
		const last = await sync(
			HOME,
			paid(lost.payoutId ?? "", next.payoutId ?? "")
		);
		expect(last.contractXp).toEqual([]);
		expect(last.payoutId).toBeUndefined();
		expect(database.documents(PAYOUT_DELIVERIES)).toHaveLength(0);
	});

	test("syncs at once pay each reward under one id", async () => {
		await owe("one", 300);
		await owe("two", 200);
		const responses = await Promise.all([
			send(HOME, paid()),
			send(AWAY, paid()),
			send(HOME, paid()),
		]);
		const byId = new Map<string, Answer["contractXp"]>();
		for (const response of responses) {
			if (response.status === 202) {
				const answer = (await response.json()) as Answer;
				if (answer.payoutId) {
					byId.set(answer.payoutId, answer.contractXp);
				}
			}
		}
		const ids = [...byId.values()].flat().map((payout) => payout.id);
		expect(ids.sort()).toEqual(["one", "two"]);
	});

	test("a plugin from before the ids is paid once, as it was", async () => {
		await owe("one", 300);
		const first = await sync(HOME, {});
		expect(first.contractXp).toEqual(EXAMPLE);
		expect(first.payoutId).toBeUndefined();
		expect((await sync(HOME, {})).contractXp).toEqual([]);
		expect(database.documents(PAYOUT_DELIVERIES)).toHaveLength(0);
	});

	test("the last sync of a merc who leaves takes nothing", async () => {
		await owe("one", 300);
		const leaving = await sync(HOME, holding());
		expect(leaving.contractXp).toEqual([]);
		expect(leaving.payoutId).toBeUndefined();
		expect((await sync(AWAY, paid())).contractXp).toEqual(EXAMPLE);
	});

	test("XP from the site waits for a sync that pays it, once", async () => {
		await oweSiteXp("cake", 500);
		const leaving = await sync(HOME, holding());
		expect(leaving.birthday.grants).toEqual([]);
		expect(database.documents(XP_GRANTS)).toMatchObject([
			{ paidAt: null, paidBy: null },
		]);
		expect((await sync(AWAY, paid())).birthday.grants).toEqual([
			{ label: "Example cake", xp: 500 },
		]);
		expect(database.documents(XP_GRANTS)).toMatchObject([{ paidBy: AWAY }]);
		expect((await sync(HOME, paid())).birthday.grants).toEqual([]);
	});

	test("a plugin from before the ids gets XP from the site as it was", async () => {
		await oweSiteXp("cake", 500);
		expect((await sync(HOME, {})).birthday.grants).toEqual([
			{ label: "Example cake", xp: 500 },
		]);
		expect((await sync(HOME, {})).birthday.grants).toEqual([]);
	});

	test("what a game server did not pay goes to the merc's next one", async () => {
		await owe("one", 300);
		const lost = await sync(HOME, paid());
		// Still that server's: another one does not pay it as well.
		expect((await sync(AWAY, paid())).contractXp).toEqual([]);
		await sync(HOME, holding());
		const away = await sync(AWAY, paid());
		expect(away.contractXp).toEqual(EXAMPLE);
		expect(away.payoutId).toBe(lost.payoutId ?? "");
		expect((await sync(HOME, paid())).contractXp).toEqual([]);
	});

	test("an older plugin on the next game server gets it once", async () => {
		await owe("one", 300);
		await sync(HOME, paid());
		await sync(HOME, holding());
		const away = await sync(AWAY, {});
		expect(away.contractXp).toEqual(EXAMPLE);
		expect(away.payoutId).toBeUndefined();
		expect((await sync(AWAY, {})).contractXp).toEqual([]);
		expect((await sync(HOME, paid())).contractXp).toEqual([]);
	});

	test("paid before the merc left, it goes nowhere else", async () => {
		await owe("one", 300);
		const first = await sync(HOME, paid());
		await sync(HOME, holding(first.payoutId ?? ""));
		expect((await sync(AWAY, paid())).contractXp).toEqual([]);
	});

	test("an answer that could not be kept pays nothing, then once", async () => {
		await owe("one", 300);
		broken = { isDown: () => true, name: PAYOUT_DELIVERIES };
		const failed = await sync(HOME, paid());
		expect(failed.contractXp).toEqual([]);
		expect(failed.payoutId).toBeUndefined();
		expect(failed.retry).toBe(true);
		broken = { isDown: () => false, name: "" };
		// It may still be on its way, so its rewards wait two minutes.
		expect((await sync(HOME, paid())).contractXp).toEqual([]);
		await database
			.collection(PAYOUT_DELIVERIES)
			.updateOne({ steamId }, { $set: { startedAt: new Date(0) } });
		const later = await sync(HOME, paid());
		expect(later.contractXp).toEqual(EXAMPLE);
		expect(later.retry).toBe(false);
		expect((await sync(HOME, paid(later.payoutId ?? ""))).contractXp).toEqual(
			[]
		);
	});

	test("a step that fails half-way is done again by the next sync", async () => {
		await owe("one", 300);
		await owe("two", 200);
		let writes = 0;
		broken = {
			isDown: () => {
				writes += 1;
				return writes === 2;
			},
			name: CONTRACT_PAYOUTS,
		};
		const failed = await sync(HOME, paid());
		expect(failed.contractXp).toEqual([]);
		expect(failed.retry).toBe(true);
		expect(failed.payoutId).toBeDefined();
		const next = await sync(HOME, paid(failed.payoutId ?? ""));
		expect(next.contractXp.map((payout) => payout.id)).toEqual(["one", "two"]);
		expect(next.retry).toBe(false);
	});
});
