import { expect, test } from "bun:test";
import { COSMETIC_CATALOG, silentNoisemaker } from "@renown/game-data";

import { ada, ben, cal } from "./chat-routes-harness";
import {
	acceptOffer,
	bars,
	closeOffer,
	createOffer,
	db,
	draft,
	holdings,
	item,
	now,
	offered,
	refused,
	seedMerc,
	startOver,
	tradeRow,
	useTrades,
	walletOf,
	world,
} from "./test-helpers/trade-kit";
import type { StoredTrade } from "./trading/trade-model";

const { joinLive, startLive } = await import("./trading/live-trade");
const { putItems } = await import("./trading/live-table");
const { markOnline } = await import("./trading/presence");

// renown#672: nobody pays bars for a Noise Maker without a sound, in a trade
// either. Example data only.

useTrades();

const found = COSMETIC_CATALOG.find(silentNoisemaker);
if (!found) {
	throw new Error("Every Noise Maker has a sound: these tests can go");
}
const silent = found;

function seedOwner(): void {
	startOver();
	seedMerc(ada, { bars: 100, items: [silent] });
	seedMerc(ben, { bars: 100 });
	seedMerc(cal);
}

test("it goes in no new offer and not on the counter", async () => {
	seedOwner();
	const before = world();
	const sell = draft(ben, [item(silent)], [bars(5)], "example-sell-1");
	expect(refused(await createOffer(db, ada.steamId, sell, now))).toContain(
		"cannot be traded"
	);
	const ask = draft(ada, [bars(5)], [item(silent)], "example-ask-1");
	expect(refused(await createOffer(db, ben.steamId, ask, now))).toContain(
		"cannot be traded"
	);
	await markOnline(db, ben.steamId, now, () => Promise.resolve(ben.name));
	const live = await startLive(db, ada.steamId, ben.steamId, now);
	if ("error" in live) {
		throw new Error(live.error);
	}
	await joinLive(db, ben.steamId, live._id, now);
	const put = await putItems(db, ada.steamId, live._id, [item(silent)], now);
	expect(put?.refused?.error).toContain("cannot be traded");
	expect(world()).toEqual(before);
});

test("an offer from before is not made, and gives everything back", async () => {
	seedOwner();
	const before = world();
	// The offer is sent while the item still trades, as it did before.
	silent.sound = "example-sound";
	let open: StoredTrade;
	try {
		open = await offered(ada, ben, [item(silent)], [bars(5)], "example-old-1");
	} finally {
		silent.sound = undefined;
	}
	const late = await acceptOffer(db, ben.steamId, open._id, open.hash, now);
	expect(refused(late)).toContain("cannot be traded");
	expect(tradeRow(open._id).status).toBe("open");
	expect(world()).toEqual(before);

	await closeOffer(db, ada.steamId, open._id, "cancel", now);
	expect(tradeRow(open._id).status).toBe("cancelled");
	expect(walletOf(ada).holds ?? []).toEqual([]);
	expect(holdings(ada)).toEqual({ bars: 100, heads: {}, items: [silent.id] });
	expect(holdings(ben).bars).toBe(100);
});
