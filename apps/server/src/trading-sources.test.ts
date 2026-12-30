import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	cosmeticItem,
	FREE_PASS_ITEMS,
	isTradableCosmetic,
	silentNoisemaker,
	weaponRankKey,
} from "@renown/game-data";

import { REWARD_GRANTS } from "./birthday-records";
import { ada, ben, cal } from "./chat-routes-harness";
import { SMISSMAS_REWARD_LEDGER } from "./smissmas-store";
import { addRow } from "./test-helpers/staff-session";
import {
	acceptOffer,
	bars,
	closeOffer,
	createOffer,
	db,
	dealDone,
	draft,
	HAT,
	holdings,
	item,
	later,
	now,
	offered,
	refused,
	seedMerc,
	startOver,
	useTrades,
	walletOf,
	world,
} from "./test-helpers/trade-kit";
import { WEAPON_MASTERY_COLLECTION } from "./weapon-mastery-store";

const { tradableOwned } = await import("./trading/holdings");
const { joinLive, startLive } = await import("./trading/live-trade");
const { putItems } = await import("./trading/live-table");
const { markOnline } = await import("./trading/presence");

// Where an item came from decides whether it trades: what a merc paid for or
// got in a trade does, what play or an event gave does not, also when the
// merc had bought it before. One test for each source. Example data only.

useTrades();

const mayTrade = async (merc: typeof ada) => [
	...(await tradableOwned(db, merc.steamId, walletOf(merc), now)),
];

/** Ada bought the item, and may trade it before `given` runs, not after. */
async function staysAfter(
	thing: CosmeticItem,
	given: () => void
): Promise<void> {
	startOver();
	seedMerc(ada, { bars: 100, items: [thing] });
	seedMerc(ben, { bars: 100 });
	seedMerc(cal);
	expect([thing.id, await mayTrade(ada)]).toEqual([thing.id, [thing.id]]);
	const open = await offered(ada, ben, [item(thing)], [], "example-before-1");
	given();
	expect([thing.id, await mayTrade(ada)]).toEqual([thing.id, []]);

	const before = world();
	// An offer sent before is not made, and a new one is not sent.
	const late = await acceptOffer(db, ben.steamId, open._id, open.hash, now);
	expect(refused(late)).toContain("not have");
	await closeOffer(db, ada.steamId, open._id, "cancel", now);
	const again = draft(ben, [item(thing)], [bars(1)], "example-after-1");
	expect(refused(await createOffer(db, ada.steamId, again, now))).toContain(
		"not have"
	);
	// Nobody can ask for it either.
	const asked = draft(ada, [bars(1)], [item(thing)], "example-after-2");
	expect(refused(await createOffer(db, ben.steamId, asked, now))).toContain(
		"not have"
	);
	// Nor can it be put on the counter.
	await markOnline(db, ben.steamId, now, () => Promise.resolve(ben.name));
	const live = await startLive(db, ada.steamId, ben.steamId, now);
	if ("error" in live) {
		throw new Error(live.error);
	}
	await joinLive(db, ben.steamId, live._id, now);
	const put = await putItems(db, ada.steamId, live._id, [item(thing)], now);
	expect(put?.refused?.error).toContain("not have");
	expect(world()).toEqual(before);
	expect(holdings(ada).items).toEqual([thing.id]);
}

/** The item is in the wallet and nobody paid for it. */
async function neverFromStart(thing: CosmeticItem, given: () => void) {
	startOver();
	seedMerc(ada, { wallet: { owned: [thing.id] } });
	given();
	expect([thing.id, await mayTrade(ada)]).toEqual([thing.id, []]);
}

describe("stays with the merc", () => {
	test("earned: an item that play pays by now", async () => {
		const golden = COSMETIC_CATALOG.filter(
			(entry) =>
				isTradableCosmetic(entry) &&
				entry.alsoEarned?.rule.type === "weaponMastery"
		);
		expect(golden.length).toBeGreaterThan(0);
		for (const thing of golden.slice(0, 3)) {
			const rule = thing.alsoEarned?.rule;
			if (rule?.type !== "weaponMastery") {
				throw new Error("The rule changed");
			}
			const mastered = () =>
				addRow(WEAPON_MASTERY_COLLECTION, {
					_id: ada.steamId,
					paid: [weaponRankKey(rule.weapon, rule.rank)],
					steamId: ada.steamId,
				});
			await staysAfter(thing, mastered);
			await neverFromStart(thing, mastered);
		}
	});

	test("Smissmas: an item a contract gave", async () => {
		const contract = () =>
			addRow(SMISSMAS_REWARD_LEDGER, {
				_id: `${ada.steamId}:example-contract`,
				contractId: "example-contract",
				items: [HAT.id],
				steamId: ada.steamId,
				year: 2026,
			});
		await staysAfter(HAT, contract);
		await neverFromStart(HAT, contract);
	});

	test("season pass: every item of a pass the Store sells too", async () => {
		const shared = FREE_PASS_ITEMS.flatMap((pass) => {
			const sold = cosmeticItem(pass.reward.cosmeticId);
			// A Noise Maker without a sound goes in no offer at all.
			return sold && isTradableCosmetic(sold) && !silentNoisemaker(sold)
				? [{ pass, sold }]
				: [];
		});
		expect(shared.length).toBeGreaterThan(0);
		for (const { pass, sold } of shared) {
			// A pass writes the item's own id, and wrote its own id before.
			for (const itemId of new Set([sold.id, pass.passId])) {
				const claimed = () =>
					addRow(REWARD_GRANTS, {
						_id: `${ada.steamId}:season-pass:${itemId}`,
						at: now,
						itemId,
						kind: sold.kind,
						source: "season-pass",
						steamId: ada.steamId,
					});
				await staysAfter(sold, claimed);
				await neverFromStart(sold, claimed);
			}
		}
	});

	test("season pass: an item only a pass has is no trade item at all", () => {
		for (const pass of FREE_PASS_ITEMS) {
			const own = cosmeticItem(pass.passId);
			expect(own && isTradableCosmetic(own) ? pass.passId : null).toBeNull();
		}
	});

	test("paid back: an item whose price went back to the merc", async () => {
		const back = () =>
			addRow("renown_bar_ledger", {
				_id: `${ada.steamId}:refund:buy:${HAT.id}`,
				amount: 0,
				applied: true,
				at: later(-1000),
				key: `refund:buy:${HAT.id}`,
				reason: `Paid back ${HAT.name}`,
				seeded: true,
				steamId: ada.steamId,
			});
		await staysAfter(HAT, back);
		await neverFromStart(HAT, back);
	});

	test("an item nobody paid for, wherever it came from", async () => {
		await neverFromStart(HAT, () => undefined);
	});
});

test("an item from a trade trades on, until play gives it too", async () => {
	await dealDone();
	expect(await mayTrade(ben)).toEqual([HAT.id]);
	addRow(REWARD_GRANTS, {
		_id: `${ben.steamId}:example`,
		at: now,
		itemId: HAT.id,
		kind: HAT.kind,
		steamId: ben.steamId,
	});
	expect(await mayTrade(ben)).toEqual([]);
});
