import { beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "mongodb";

import type { AccountLine } from "./account-history/ledger";
import {
	ada,
	advance,
	database,
	downCollections,
	postJson,
	START,
	syncToken,
	useChatRoutes,
} from "./chat-routes-harness";
import type { RenownSyncPayload } from "./renown-sync-schema";
import { syncXp } from "./test-helpers/sync-payload";

// After the harness: it sets the environment these modules read as they load.
const { recordEarnedItems } = await import("./account-history/earned-items");
const { recordItemChange } = await import("./account-history/item-changes");
const { ACCOUNT_LEDGER, ACCOUNT_MARKS } = await import(
	"./account-history/ledger"
);
const { CONTRACT_PAYOUTS } = await import("./contract-payout-store");

// The lines a game server's sync adds to a merc's account history: XP from
// play and tokens, each once, and never what has a record of its own.
// Example data only.

useChatRoutes();

const HOME = "teufort-01";
const AWAY = "expeditions-01";
const MINUTE = 60_000;

interface SyncOptions {
	/** The ids of owed XP the plugin paid; without it, an older plugin. */
	grants?: string;
	map?: string;
	paid?: string[];
	serverId?: string;
	spells?: Record<string, number>;
	tokens?: Record<string, number>;
}

let sequence = 0;
let lastBody: Record<string, unknown> = {};

beforeEach(() => {
	sequence = 0;
});

interface SyncAnswer {
	birthday: { grantsId?: string };
	payoutId?: string;
}

function post(
	body: Record<string, unknown>,
	paid: readonly string[] = [],
	grants?: string
) {
	return postJson("/api/renown/server-sync", body, {
		authorization: `Bearer ${syncToken}`,
		"X-Renown-Payouts": paid.join(",") || "none",
		...(grants === undefined ? {} : { "X-Renown-Xp-Grants": grants }),
	});
}

/** One sync a minute after the last, with this career XP on the server. */
async function sync(
	career: number,
	{
		grants,
		map = "mvm_decoy",
		paid,
		serverId = HOME,
		spells,
		tokens,
	}: SyncOptions = {}
): Promise<SyncAnswer> {
	advance(MINUTE);
	sequence += 1;
	const inventory: RenownSyncPayload["inventory"] =
		spells || tokens
			? {
					equippedSpell: null,
					spellTokens: spells ?? {},
					tokens: tokens ?? {},
				}
			: undefined;
	lastBody = {
		contracts: [],
		...(inventory ? { inventory } : {}),
		map,
		mode: "rift",
		sequence,
		serverId,
		stats: {},
		steamId: ada.steamId,
		syncedAt: new Date().toISOString(),
		xp: syncXp(career),
	};
	const response = await post(lastBody, paid, grants);
	expect(response.status).toBe(202);
	return (await response.json()) as SyncAnswer;
}

const ledger = () =>
	database.documents(ACCOUNT_LEDGER) as unknown as readonly AccountLine[];
const amounts = (kind: string) =>
	ledger()
		.filter((line) => line.kind === kind)
		.map((line) => [line.reason, line.amount]);

describe("XP from play", () => {
	test("one line grows while the merc plays on, and a new map starts one", async () => {
		await sync(100);
		await sync(250);
		expect(amounts("xp")).toEqual([["Played on Decoy", 250]]);
		await sync(300, { map: "mvm_coaltown" });
		expect(amounts("xp")).toEqual([
			["Played on Decoy", 250],
			["Played on Coal Town", 50],
		]);
		advance(31 * MINUTE);
		await sync(320, { map: "mvm_coaltown" });
		expect(amounts("xp").at(-1)).toEqual(["Played on Coal Town", 20]);
		expect(ledger()).toHaveLength(3);
		expect(ledger()[0]).toMatchObject({
			kind: "xp",
			source: HOME,
			steamId: ada.steamId,
		});
		expect(ledger()[0]?.expiresAt).toBeInstanceOf(Date);
	});

	test("a sync sent again writes nothing twice", async () => {
		await sync(100, { tokens: { "class:commando:heavy": 1 } });
		const before = JSON.stringify(ledger());
		expect((await post(lastBody)).status).toBe(409);
		expect(JSON.stringify(ledger())).toBe(before);
	});

	test("XP from before the history is not listed", async () => {
		database.seed("renown_server_progress", [
			{
				inventory: { spellTokens: {}, tokens: { "class:elite:medic": 2 } },
				receivedAt: new Date(START - MINUTE),
				sequence: 0,
				serverId: HOME,
				stats: {},
				steamId: ada.steamId,
				syncedAt: new Date(START - MINUTE),
				xp: syncXp(5000),
			},
		]);
		await sync(5200, { tokens: { "class:elite:medic": 2 } });
		expect(amounts("xp")).toEqual([["Played on Decoy", 200]]);
		expect(amounts("tokens")).toEqual([]);
	});

	test("each server's XP counts from that server's last report", async () => {
		await sync(100);
		await sync(40, { serverId: AWAY });
		await sync(130);
		expect(ledger().map((line) => [line.source, line.amount])).toEqual([
			[HOME, 130],
			[AWAY, 40],
		]);
	});

	/** XP the site owes the merc, as a daily duty gives it. */
	const oweDutyXp = () =>
		database.seed("renown_xp_grants", [
			{
				_id: "duty:example",
				createdAt: new Date(),
				label: "Daily duty, day 1",
				paidAt: null,
				paidBy: null,
				source: "daily-duty",
				steamId: ada.steamId,
				xp: 75,
			},
		]);

	test("XP the site gave is not listed as play", async () => {
		await sync(100);
		oweDutyXp();
		// The answer of this sync hands the grant out.
		await sync(110);
		expect(database.documents("renown_xp_grants")[0]?.paidBy).toBe(HOME);
		await sync(110 + 75 + 5);
		expect(amounts("xp")).toEqual([["Played on Decoy", 115]]);
	});

	test("nor when the answer with it was lost and came again (#784)", async () => {
		await sync(100, { grants: "none" });
		oweDutyXp();
		const lost = await sync(110, { grants: "none" });
		const { birthday } = await sync(120, { grants: "none" });
		expect(birthday.grantsId).toBeDefined();
		expect(birthday.grantsId).toBe(lost.birthday.grantsId);
		expect(amounts("xp")).toEqual([["Played on Decoy", 120]]);
		await sync(120 + 75 + 5, { grants: birthday.grantsId });
		expect(amounts("xp")).toEqual([["Played on Decoy", 125]]);
		// The plugin names it again: it counts once.
		await sync(230, { grants: birthday.grantsId });
		expect(amounts("xp")).toEqual([["Played on Decoy", 155]]);
	});

	test("XP of a contract the plugin paid is not listed as play", async () => {
		await sync(100);
		await database.collection(CONTRACT_PAYOUTS).insertOne({
			_id: `${ada.steamId}:example`,
			announcedAt: null,
			announcedBy: null,
			contractId: "example",
			paidPeriod: "example",
			steamId: ada.steamId,
			struckAt: new Date(),
			title: "Example contract",
			xp: 300,
		});
		const { payoutId } = await sync(100);
		expect(payoutId).toBeDefined();
		await sync(420, { paid: [payoutId ?? ""] });
		expect(amounts("xp")).toEqual([["Played on Decoy", 120]]);
		// The plugin names the payout again: it counts once.
		await sync(430, { paid: [payoutId ?? ""] });
		expect(amounts("xp")).toEqual([["Played on Decoy", 130]]);
	});

	test("a write cut short is finished by the next sync", async () => {
		await sync(100);
		downCollections.add(ACCOUNT_LEDGER);
		await sync(160, { tokens: { "class:commando:heavy": 1 } });
		expect(amounts("xp")).toEqual([["Played on Decoy", 100]]);
		downCollections.delete(ACCOUNT_LEDGER);
		await sync(200, { tokens: { "class:commando:heavy": 1 } });
		expect(amounts("xp")).toEqual([["Played on Decoy", 200]]);
		expect(amounts("tokens")).toEqual([["Found on Decoy", 1]]);
		const mark = database
			.documents(ACCOUNT_MARKS)
			.find((entry) => entry._id === `${HOME}:${ada.steamId}`);
		expect(mark?.pending).toEqual([]);
	});

	test("a sync is kept while the history is down", async () => {
		downCollections.add(ACCOUNT_LEDGER);
		downCollections.add(ACCOUNT_MARKS);
		await sync(100);
		expect(database.documents("renown_server_progress")).toHaveLength(1);
	});
});

describe("tokens", () => {
	test("a drop and a used token are a line each", async () => {
		await sync(0, { tokens: { "class:commando:heavy": 1 } });
		await sync(0, {
			spells: { fireball: 1 },
			tokens: { "class:commando:heavy": 3 },
		});
		await sync(0, { tokens: { "class:commando:heavy": 2 } });
		expect(
			ledger().map((line) => [line.name, line.amount, line.reason])
		).toEqual([
			["Heavy Token", 1, "Found on Decoy"],
			["Fireball Spell", 1, "Found on Decoy"],
			["Heavy Token", 2, "Found on Decoy"],
			["Fireball Spell", -1, "Used on Decoy"],
			["Heavy Token", -1, "Used on Decoy"],
		]);
	});

	test("a plugin that sends no inventory changes no token", async () => {
		await sync(10, { tokens: { "class:commando:heavy": 1 } });
		await sync(20);
		await sync(30, { tokens: { "class:commando:heavy": 1 } });
		expect(amounts("tokens")).toEqual([["Found on Decoy", 1]]);
	});
});

describe("items play gives", () => {
	const db = database as unknown as Db;
	const TITLE = "title-contributor";
	const change = (amount: -1 | 1) =>
		recordItemChange(db, {
			amount,
			at: new Date(),
			itemId: TITLE,
			reason: "Example",
			source: "Linked accounts",
			steamId: ada.steamId,
		});

	test("given, taken back and given again are three lines", async () => {
		await change(1);
		await change(1);
		await change(-1);
		await change(-1);
		await change(1);
		expect(ledger().map((line) => line.amount)).toEqual([1, -1, 1]);
		expect(ledger().some((line) => line.expiresAt)).toBe(false);
	});

	test("an item a reward grant gives gets no second line", async () => {
		await recordEarnedItems(
			db,
			ada.steamId,
			[
				{
					id: "hat-party-hat",
					rule: { itemId: "hat-party-hat", type: "rewardGrant" },
				},
				{ id: TITLE, rule: { type: "contributor" } },
			],
			new Set(["hat-party-hat"]),
			new Date()
		);
		expect(ledger().map((line) => line.itemId)).toEqual([TITLE]);
	});
});
