import { describe, expect, test } from "bun:test";
import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	isTradableCosmetic,
	tradeItemOf,
} from "@renown/game-data";

import { ada, ben } from "./chat-routes-harness";
import {
	acceptOffer,
	createOffer,
	db,
	draft,
	equipCosmetic,
	holdings,
	item,
	now,
	offered,
	ONE_OF_EACH,
	refused,
	seedMerc,
	startOver,
	useTrades,
	walletOf,
} from "./test-helpers/trade-kit";

const { lookOf, meAnswer, publicLookOf, readLooks, wornWeaponsOf } =
	await import("./cosmetics-store");

// Everything that can hang on an item stops showing it the moment the item
// goes to another merc. Example data only.

useTrades();

async function give(gone: CosmeticItem): Promise<void> {
	const { _id, hash } = await offered(ada, ben, [item(gone)], []);
	expect(
		refused(await acceptOffer(db, ben.steamId, _id, hash, now))
	).toBeNull();
	expect(holdings(ada).items).not.toContain(gone.id);
	expect(holdings(ben).items).toContain(gone.id);
}

function ofKind(kind: string): CosmeticItem {
	const found = ONE_OF_EACH.find((entry) => entry.kind === kind);
	if (!found) {
		throw new Error(`No ${kind} trades`);
	}
	return found;
}

describe("an item that is worn and goes", () => {
	for (const worn of ONE_OF_EACH) {
		test(`${worn.kind}: its slot shows it no more`, async () => {
			startOver();
			seedMerc(ada, { items: [worn] });
			seedMerc(ben);
			const slot = await equipCosmetic(
				db,
				ada.steamId,
				worn.kind,
				worn.id,
				now
			);
			const wears = Object.values(lookOf(walletOf(ada)));
			expect(wears.includes(worn.id)).toBe(slot === null);
			await give(worn);
			const wallet = walletOf(ada);
			const looks = await readLooks(db, [ada.steamId, ben.steamId]);
			for (const look of [
				lookOf(wallet),
				publicLookOf(wallet),
				meAnswer(ada.steamId, wallet).equipped,
				looks[ada.steamId] ?? {},
				// The other merc puts it on, or not: nobody does it for them.
				looks[ben.steamId] ?? {},
			]) {
				expect(Object.values(look)).not.toContain(worn.id);
			}
			expect(
				(await equipCosmetic(db, ada.steamId, worn.kind, worn.id, now))?.status
			).toBeGreaterThanOrEqual(400);
		});
	}

	test("most kinds really have a slot, so the test above says something", async () => {
		let slots = 0;
		for (const worn of ONE_OF_EACH) {
			startOver();
			seedMerc(ada, { items: [worn] });
			slots +=
				(await equipCosmetic(db, ada.steamId, worn.kind, worn.id, now)) === null
					? 1
					: 0;
		}
		expect(slots).toBeGreaterThan(5);
	});

	test("an Australium weapon, worn or taken off", async () => {
		const gun = ofKind("australium");
		for (const weaponsOff of [[], [gun.id]]) {
			startOver();
			seedMerc(ada, { items: [gun], wallet: { weaponsOff } });
			seedMerc(ben);
			expect(wornWeaponsOf(walletOf(ada))).toEqual(
				weaponsOff.length > 0 ? [] : [gun.id]
			);
			await give(gun);
			expect(wornWeaponsOf(walletOf(ada))).toEqual([]);
			expect(meAnswer(ada.steamId, walletOf(ada)).weaponsOff ?? []).toEqual([]);
			expect(wornWeaponsOf(walletOf(ben))).toEqual([gun.id]);
		}
	});

	test("a sheen on one weapon", async () => {
		const sheen = ofKind("sheen");
		startOver();
		seedMerc(ada, {
			items: [sheen],
			wallet: { weaponSheens: { scattergun: sheen.id } },
		});
		seedMerc(ben);
		expect(meAnswer(ada.steamId, walletOf(ada)).weaponSheens).toEqual({
			scattergun: sheen.id,
		});
		await give(sheen);
		expect(meAnswer(ada.steamId, walletOf(ada)).weaponSheens ?? {}).toEqual({});
	});
});

test("a taunt, a title and everything else not sold for bars stays", async () => {
	const kinds = new Map(
		COSMETIC_CATALOG.filter((entry) => !isTradableCosmetic(entry)).map(
			(entry) => [`${entry.kind}:${entry.source.kind}`, entry]
		)
	);
	expect([...kinds.keys()].some((key) => key.startsWith("taunt:"))).toBe(true);
	for (const kept of kinds.values()) {
		startOver();
		seedMerc(ada, { items: [kept] });
		seedMerc(ben);
		const sent = await createOffer(
			db,
			ada.steamId,
			draft(ben, [{ count: 1, itemId: tradeItemOf(kept.id) }], []),
			now
		);
		expect(refused(sent)).not.toBeNull();
	}
});
