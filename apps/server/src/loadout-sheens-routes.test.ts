import { expect, test } from "bun:test";

import {
	database,
	expectSiteReadsAsSent,
	merc,
	PRIVATE_REPLY,
	player,
	START,
	SMALL_REPLY,
	steamReplies,
	useLoadoutRoutes,
} from "./loadout-routes-harness";

// The public loadout wears the merc's Renown sheens, so the site's 3D mercs
// show them. Example data only.

useLoadoutRoutes();

const GREEN = "sheen-mean-green";

function seedWallet(extra: Record<string, unknown>): void {
	const at = new Date(START);
	database.seed("renown_cosmetics", [
		{
			_id: merc.steamId,
			bars: 0,
			createdAt: at,
			creditCount: 0,
			credited: [],
			equipped: {},
			owned: [GREEN],
			updatedAt: at,
			...extra,
		},
	]);
}

test("a sheen picked for a weapon is on it, and on no other", async () => {
	steamReplies.set(merc.steamId, SMALL_REPLY);
	seedWallet({ weaponSheens: { shovel: GREEN } });
	const { body, response } = await player(merc.steamId);
	expect(response.status).toBe(200);
	expect(body.classes).toEqual({
		soldier: [
			{ defindex: 513, position: "primary", quality: 6 },
			{ defindex: 6, position: "melee", quality: 0, renownSheen: 4 },
		],
	});
	expectSiteReadsAsSent(body);
	// Nothing else of the wallet is told.
	expect(JSON.stringify(body)).not.toContain("owned");
});

test("the sheen on every weapon is on every weapon", async () => {
	steamReplies.set(merc.steamId, SMALL_REPLY);
	seedWallet({ equipped: { sheen: GREEN } });
	const { body } = await player(merc.steamId);
	const classes = body.classes as Record<string, { renownSheen?: number }[]>;
	expect(Object.keys(classes)).toHaveLength(9);
	expect(classes.soldier).toHaveLength(3);
	for (const item of Object.values(classes).flat()) {
		expect(item.renownSheen).toBe(4);
	}
});

test("a wallet without sheens changes nothing", async () => {
	steamReplies.set(merc.steamId, SMALL_REPLY);
	seedWallet({});
	expect((await player(merc.steamId)).body.classes).toEqual({
		soldier: [{ defindex: 513, position: "primary", quality: 6 }],
	});
});

test("a private backpack still shows nothing", async () => {
	steamReplies.set(merc.steamId, PRIVATE_REPLY);
	seedWallet({ equipped: { sheen: GREEN } });
	const { body } = await player(merc.steamId);
	expect(body.private).toBe(true);
	expect(body.classes).toEqual({});
});
