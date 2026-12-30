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
import { XP_DELIVERIES } from "./payout-delivery-model";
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

// XP owed from the site, until the plugin says that it paid it (#784).
// Example data only.

useRenownRoutes();

const { steamId } = defaultPayload;
const HOME = "teufort-01";
const AWAY = "expeditions-01";

interface Birthday {
	grants: { label: string; xp: number }[];
	grantsId?: string;
}

/** The headers of a plugin that knows the ids: the owed XP it paid. */
const paid = (...ids: string[]) => ({
	"X-Renown-Payouts": "none",
	"X-Renown-Xp-Grants": ids.join(",") || "none",
});
/** Its last sync of a merc who leaves. */
const holding = (...ids: string[]) => ({
	...paid(...ids),
	"X-Renown-Payouts-Hold": "1",
});
/** The plugin from before: it knows payout ids, but none of owed XP. */
const OLDER = { "X-Renown-Payouts": "none" };
const OLDER_HOLDING = { ...OLDER, "X-Renown-Payouts-Hold": "1" };

let sequence = 0;
/** The payouts each server paid last: with one unpaid, owed XP waits. */
const payoutsPaid = new Map<string, string>();

async function send(serverId: string, plugin: Record<string, string>) {
	sequence += 1;
	const response = await postJson(
		"/api/renown/server-sync",
		{
			...makePayload({ contracts: [], sequence, serverId, stats: {} }),
			run: undefined,
		},
		{
			authorization: `Bearer ${syncToken}`,
			...plugin,
			"X-Renown-Payouts": payoutsPaid.get(serverId) ?? "none",
		}
	);
	if (response.status === 202) {
		const { payoutId } = (await response.clone().json()) as {
			payoutId?: string;
		};
		if (payoutId) {
			payoutsPaid.set(serverId, payoutId);
		}
	}
	return response;
}

/** One sync; answers the owed XP in it. */
async function sync(
	serverId: string,
	plugin: Record<string, string>
): Promise<Birthday> {
	const response = await send(serverId, plugin);
	expect(response.status).toBe(202);
	return ((await response.json()) as { birthday: Birthday }).birthday;
}

async function owe(id: string, xp: number): Promise<void> {
	await database.collection(XP_GRANTS).insertOne({
		_id: `example:${id}`,
		createdAt: new Date(Date.now() - xp),
		label: `Example ${id}`,
		paidAt: null,
		paidBy: null,
		source: "example",
		steamId,
		xp,
	});
}

const ONE = [{ label: "Example one", xp: 300 }];

describe("XP owed from the site", () => {
	const plain = database.collection;
	const collections = spyOn(database, "collection");
	let broken: string | null = null;
	beforeEach(() => {
		resetRouteInvariants();
		payoutsPaid.clear();
		broken = null;
		collections.mockImplementation((name) =>
			name === broken
				? failingUpdatesWhile(plain(name), () => true)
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
		expect(lost.grants).toEqual(ONE);
		expect(lost.grantsId).toMatch(/^[0-9a-f]{12}$/);
		// Something new waits until the first answer is settled.
		await owe("two", 200);
		const again = await sync(HOME, paid("0123456789ab"));
		expect(again.grants).toEqual(ONE);
		expect(again.grantsId).toBe(lost.grantsId ?? "");
		const next = await sync(HOME, paid(lost.grantsId ?? ""));
		expect(next.grants).toEqual([{ label: "Example two", xp: 200 }]);
		expect(next.grantsId).not.toBe(lost.grantsId ?? "");
		const last = await sync(
			HOME,
			paid(next.grantsId ?? "", lost.grantsId ?? "")
		);
		expect(last.grants).toEqual([]);
		expect(last.grantsId).toBeUndefined();
		expect(database.documents(XP_DELIVERIES)).toHaveLength(0);
		expect(database.documents(XP_GRANTS)).toMatchObject([
			{ deliveryId: null, paidBy: HOME },
			{ deliveryId: null, paidBy: HOME },
		]);
	});

	test("syncs at once pay each grant under one id", async () => {
		await owe("one", 300);
		await owe("two", 200);
		const responses = await Promise.all([
			send(HOME, paid()),
			send(AWAY, paid()),
			send(HOME, paid()),
		]);
		const byId = new Map<string, Birthday["grants"]>();
		for (const response of responses) {
			if (response.status === 202) {
				const { birthday } = (await response.json()) as { birthday: Birthday };
				if (birthday.grantsId) {
					// The same id always stands for the same XP.
					expect(birthday.grants).toEqual(
						byId.get(birthday.grantsId) ?? birthday.grants
					);
					byId.set(birthday.grantsId, birthday.grants);
				}
			}
		}
		const amounts = [...byId.values()].flat().map(({ xp }) => xp);
		expect(amounts.sort()).toEqual([200, 300]);
	});

	test("what a merc left behind goes to their next game server, once", async () => {
		await owe("one", 300);
		const lost = await sync(HOME, paid());
		// Still that server's: another one does not pay it as well.
		expect((await sync(AWAY, paid())).grants).toEqual([]);
		expect((await sync(HOME, holding())).grants).toEqual([]);
		const away = await sync(AWAY, paid());
		expect(away).toMatchObject({ grants: ONE, grantsId: lost.grantsId });
		expect((await sync(HOME, paid())).grants).toEqual([]);
		expect((await sync(AWAY, paid(away.grantsId ?? ""))).grants).toEqual([]);
		expect(database.documents(XP_GRANTS)).toMatchObject([{ paidBy: AWAY }]);
	});

	test("paid before the merc left, it goes nowhere else", async () => {
		await owe("one", 300);
		const first = await sync(HOME, paid());
		await sync(HOME, holding(first.grantsId ?? ""));
		expect((await sync(AWAY, paid())).grants).toEqual([]);
		expect((await sync(AWAY, OLDER)).grants).toEqual([]);
	});

	test("an older plugin gets it once and without an id, as it was", async () => {
		await owe("one", 300);
		expect((await sync(HOME, OLDER_HOLDING)).grants).toEqual([]);
		const first = await sync(HOME, OLDER);
		expect(first.grants).toEqual(ONE);
		expect(first.grantsId).toBeUndefined();
		expect((await sync(HOME, OLDER)).grants).toEqual([]);
		expect(database.documents(XP_DELIVERIES)).toHaveLength(0);
		// Nor does the new plugin on the same server get it again.
		expect((await sync(HOME, paid())).grants).toEqual([]);
	});

	test("an older plugin on the next game server gets it once", async () => {
		await owe("one", 300);
		await sync(HOME, paid());
		// The first server may still pay it.
		expect((await sync(AWAY, OLDER)).grants).toEqual([]);
		await sync(HOME, holding());
		const away = await sync(AWAY, OLDER);
		expect(away.grants).toEqual(ONE);
		expect(away.grantsId).toBeUndefined();
		expect((await sync(AWAY, OLDER)).grants).toEqual([]);
		expect((await sync(HOME, paid())).grants).toEqual([]);
	});

	test("a report is refused while its paid XP cannot be written down", async () => {
		await owe("one", 300);
		const { grantsId = "" } = await sync(HOME, paid());
		broken = XP_GRANTS;
		expect((await send(HOME, paid(grantsId))).status).toBe(503);
		broken = null;
		expect((await sync(HOME, paid(grantsId))).grants).toEqual([]);
		expect(database.documents(XP_GRANTS)).toMatchObject([
			{ deliveryId: null, paidBy: HOME },
		]);
		expect(database.documents(XP_DELIVERIES)).toHaveLength(0);
	});
});
