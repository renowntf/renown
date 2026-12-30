// Cosmetics in the mock API (see dev-mock-api.ts and the design in
// apps/fumadocs/content/docs/cosmetics.mdx). EXAMPLE DATA ONLY: the catalog,
// the example merc's bars and items, and every other merc's look are made up
// for previews. Nothing of it may reach the app; the real catalog and answers
// come from Engineering's API.
//
//   GET  /api/renown/cosmetics                   the catalog, every item in the doc,
//                                                and the taunts (dev-mock-taunts.ts)
//   GET  /api/renown/cosmetics/me                the example merc (MOCK_SIGNED_IN=1):
//                                                128 Australium bars, a mix of items,
//                                                a full loadout on
//   POST /api/renown/cosmetics/buy    { itemId } spends bars, kept in memory
//   PUT  /api/renown/cosmetics/equip  { kind, itemId | null }
//   PUT  /api/renown/cosmetics/weapon { itemId, worn } an owned Australium
//   PUT  /api/renown/cosmetics/weapon-sheen { weapon, itemId | null } an
//                                                owned sheen on one weapon
//   PUT  /api/renown/cosmetics/title-text { text } the words on the custom title
//   The taunt bar and the squad's victory poses: dev-mock-taunts.ts
//   GET  /api/renown/cosmetics/player/:steamId   a merc's look (varied per merc)
//   GET  /api/renown/cosmetics/players?ids=a,b   PROPOSAL, many looks at once:
//                                                { players: { [steamId]: equipped } }
//
//   MOCK_COSMETICS=closed   answer 404, as an API from before cosmetics does
//
// Pictures: the backpack icons in apps/web/public/assets/renown/cosmetics
// (hats/, paints/, noisemakers/, manifest.json). A missing file is fine: the
// card leaves the hat off rather than showing a broken image.
//
// Money rule: Australium bars only (one whole number), never dollars, and
// nothing here changes combat.
//
// The parts: dev-mock-cosmetics-source.ts (prices), -wearables.ts and
// -card.ts (the items), -catalog.ts (all of them) and -looks.ts (who wears
// what).

import {
	COSMETIC_CATALOG,
	CUSTOM_TITLE_ID,
	cleanCustomTitle,
	customTitleProblem,
} from "../packages/game-data/src/index";
import { isCosmeticSlot } from "../apps/web/src/components/cosmetics/types";
import { unsoldBackground } from "../packages/game-data/src/index";
import { cleanWeaponSheens } from "../packages/game-data/src/weapon-sheens";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import {
	CATALOG_BY_ID,
	catalogOfKind,
	MOCK_CATALOG,
} from "./dev-mock-cosmetics-catalog";
import { lookOf, me, meAnswer } from "./dev-mock-cosmetics-looks";
import {
	MOCK_TAUNTS,
	MOCK_TAUNTS_BY_ID,
	mockSaveTaunts,
	mockVictoryTaunts,
} from "./dev-mock-taunts";

export { MOCK_CATALOG } from "./dev-mock-cosmetics-catalog";
export { STRANGE_RANKS } from "./dev-mock-cosmetics-wearables";

const mode = process.env.MOCK_COSMETICS ?? "open";

/** The poses' animated upgrades: the real entries, which have no card slot. */
const ANIMATED = COSMETIC_CATALOG.filter((item) => item.group === "animation");

function buy(itemId: unknown): MockAnswer {
	// A card item, a taunt (dev-mock-taunts.ts) or an animated pose.
	const item =
		typeof itemId === "string"
			? (CATALOG_BY_ID.get(itemId) ??
				MOCK_TAUNTS_BY_ID.get(itemId) ??
				ANIMATED.find((entry) => entry.id === itemId))
			: undefined;
	if (!item) {
		return refuse("No such item", 404);
	}
	if (me.owned.includes(item.id)) {
		return refuse("Already in your backpack", 409);
	}
	if (item.source.kind === "earned") {
		return refuse("Earned in play, never sold", 403);
	}
	const needs = ANIMATED.find((entry) => entry.id === item.id)?.requires;
	if (needs && !me.owned.includes(needs)) {
		return refuse("Buy the item it upgrades first", 409);
	}
	const price = item.source.kind === "bars" ? item.source.bars : 0;
	if (price > me.bars) {
		return refuse("Not enough Australium bars", 409);
	}
	me.bars -= price;
	me.owned.push(item.id);
	return ok(meAnswer());
}

function equip(kind: unknown, itemId: unknown): MockAnswer {
	// Only a kind with an equip slot can be equipped (not an Australium).
	const slot =
		isCosmeticSlot(kind) && catalogOfKind(kind).length > 0 ? kind : null;
	if (!slot) {
		return refuse("No such slot", 400);
	}
	if (itemId === null || itemId === undefined || itemId === "") {
		const equipped = { ...me.equipped };
		delete equipped[slot];
		if (slot === "title") {
			delete equipped.titleText;
		}
		me.equipped = equipped;
		return ok(meAnswer());
	}
	// A background that is never sold is no Catalog item. The API checks the
	// clears of a map view; here every one of them may be put on.
	if (typeof itemId === "string" && unsoldBackground(slot, itemId)) {
		me.equipped = { ...me.equipped, [slot]: itemId };
		return ok(meAnswer());
	}
	const item =
		typeof itemId === "string" ? CATALOG_BY_ID.get(itemId) : undefined;
	if (!item) {
		return refuse("No such item", 404);
	}
	if (item.kind !== slot) {
		return refuse("That item does not go in this slot", 400);
	}
	if (!me.owned.includes(item.id) && item.source.kind !== "free") {
		return refuse("Not in your backpack", 403);
	}
	if (slot === "title") {
		if (item.id === CUSTOM_TITLE_ID && !me.titleText) {
			return refuse("Write your title in the Loadout first", 409);
		}
		const { titleText: _words, ...others } = me.equipped;
		me.equipped = {
			...others,
			title: item.id,
			...(item.id === CUSTOM_TITLE_ID && me.titleText
				? { titleText: me.titleText }
				: {}),
		};
		return ok(meAnswer());
	}
	me.equipped = { ...me.equipped, [slot]: item.id };
	return ok(meAnswer());
}

/** The API refuses more words than this (its custom-title.ts). */
function setTitleText(raw: unknown): MockAnswer {
	const words = typeof raw === "string" ? cleanCustomTitle(raw) : "";
	const problem = customTitleProblem(words);
	if (problem) {
		return refuse(problem, 400);
	}
	if (words.toLowerCase().includes("admin")) {
		return refuse("That reads like Renown staff. Pick other words.", 400);
	}
	if (!me.owned.includes(CUSTOM_TITLE_ID)) {
		return refuse("Not in your backpack", 403);
	}
	me.titleText = words;
	me.equipped = { ...me.equipped, title: CUSTOM_TITLE_ID, titleText: words };
	return ok(meAnswer());
}

function wearWeapon(itemId: unknown, worn: unknown): MockAnswer {
	const item =
		typeof itemId === "string" ? CATALOG_BY_ID.get(itemId) : undefined;
	if (typeof worn !== "boolean") {
		return refuse("Bad request", 400);
	}
	if (item?.kind !== "australium") {
		return refuse("No such weapon", 404);
	}
	if (!me.owned.includes(item.id)) {
		return refuse("Not in your backpack", 403);
	}
	const others = me.weaponsOff.filter((id) => id !== item.id);
	me.weaponsOff = worn ? others : [...others, item.id];
	return ok(meAnswer());
}

function setWeaponSheen(weapon: unknown, itemId: unknown): MockAnswer {
	if (typeof weapon !== "string") {
		return refuse("Bad request", 400);
	}
	const { [weapon]: _old, ...others } = me.weaponSheens;
	if (itemId === null) {
		me.weaponSheens = others;
		return ok(meAnswer());
	}
	const picks = cleanWeaponSheens({ [weapon]: itemId }, me.owned);
	if (!picks[weapon]) {
		return refuse("Not in your backpack", 403);
	}
	me.weaponSheens = { ...others, ...picks };
	return ok(meAnswer());
}

/** Answers a cosmetics request, or null when the path is another one. */
export async function handleMockCosmetics(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname, searchParams } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/cosmetics")) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const path = pathname.slice("/api/renown/cosmetics".length);
	if (path === "" || path === "/") {
		return ok({ items: [...MOCK_CATALOG, ...MOCK_TAUNTS, ...ANIMATED] });
	}
	if (path === "/me") {
		return signedIn ? ok(meAnswer()) : refuse("Authentication required", 401);
	}
	if (path === "/buy" && request.method === "POST") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		return buy((await readJsonBody(request)).itemId);
	}
	if (path === "/equip" && request.method === "PUT") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const body = await readJsonBody(request);
		return equip(body.kind, body.itemId);
	}
	if (path === "/weapon" && request.method === "PUT") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const body = await readJsonBody(request);
		return wearWeapon(body.itemId, body.worn);
	}
	if (path === "/weapon-sheen" && request.method === "PUT") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const body = await readJsonBody(request);
		return setWeaponSheen(body.weapon, body.itemId);
	}
	if (path === "/title-text" && request.method === "PUT") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		return setTitleText((await readJsonBody(request)).text);
	}
	if (path === "/taunts" && request.method === "PUT") {
		if (!signedIn) {
			return refuse("Authentication required", 401);
		}
		const tauntBar = mockSaveTaunts(await readJsonBody(request));
		return tauntBar ? ok({ tauntBar }) : refuse("Not a taunt bar", 400);
	}
	if (path === "/victory") {
		const ids = (searchParams.get("ids") ?? "").split(",").filter(Boolean);
		return ok({ taunts: mockVictoryTaunts(ids) });
	}
	const player = path.match(/^\/player\/([^/]+)$/);
	if (player) {
		const steamId = decodeURIComponent(player[1] ?? "");
		return ok({ equipped: lookOf(steamId), steamId });
	}
	if (path === "/players") {
		const ids = (searchParams.get("ids") ?? "")
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean)
			.slice(0, 200);
		return ok({
			players: Object.fromEntries(ids.map((id) => [id, lookOf(id)])),
		});
	}
	return refuse("Not in the mock API", 404);
}
