import { beforeAll, describe, expect, test } from "bun:test";
import {
	type PortalSnapshot,
	SPELL_SHOP_IN_GAME_LINE,
	SPELL_SHOP_ITEMS,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { SpellShelf as SpellShelfType } from "./store-spells";
import type { spellProblem as SpellProblem } from "./use-spell-shop";

// The Store's Spells shelf in its two modes (spellShelf, store-shelves.ts).
// "in-game" must never be a price list with a way to buy that is not there:
// no button of any kind, no Owned (the game keeps that ledger), and the one
// line naming the game's menu.

let SpellShelf: typeof SpellShelfType;
let spellProblem: typeof SpellProblem;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ SpellShelf } = await import("./store-spells"));
	({ spellProblem } = await import("./use-spell-shop"));
}, 30_000);

const snapshot = { spellShop: SPELL_SHOP_ITEMS } as unknown as PortalSnapshot;
const OWNED = new Set(["spell-fireball"]);
const buyNothing = () => Promise.resolve();

function render(mode: "buy" | "in-game", bars: number) {
	return renderToStaticMarkup(
		<SpellShelf
			bars={bars}
			mode={mode}
			onBuySpell={buyNothing}
			ownedSpellItems={OWNED}
			snapshot={snapshot}
		/>
	);
}

// Each price is the store's bar (StorePrice): "N Australium bars" for a
// screen reader, the bar and the number on screen.
const prices = (html: string) =>
	[...html.matchAll(/aria-label="([\d,]+) Australium bars?"/g)].map((part) =>
		Number(part[1]?.replaceAll(",", ""))
	);

describe("the Spells shelf", () => {
	test("in-game: prices and one line, no button and no Owned", () => {
		const html = render("in-game", 500);
		expect(html).not.toContain("<button");
		expect(html).not.toContain("Owned");
		expect(
			html.split(SPELL_SHOP_IN_GAME_LINE.replaceAll(">", "&gt;"))
		).toHaveLength(2);
		expect(prices(html)).toEqual(SPELL_SHOP_ITEMS.map((item) => item.costBars));
	});

	test("buy: a Buy on each spell not owned, Owned on the one owned", () => {
		const html = render("buy", 500);
		expect(html).not.toContain(SPELL_SHOP_IN_GAME_LINE.replaceAll(">", "&gt;"));
		expect(html.match(/>Buy<\/button>/g)).toHaveLength(
			SPELL_SHOP_ITEMS.length - 1
		);
		expect(html).toContain("<span>Owned</span>");
		expect(html).not.toContain("disabled");
		expect(prices(html)).toEqual(SPELL_SHOP_ITEMS.map((item) => item.costBars));
	});

	test("buy: Buy is off while the bars fall short", () => {
		const html = render("buy", 0);
		expect(html.match(/disabled=""/g)).toHaveLength(
			SPELL_SHOP_ITEMS.length - 1
		);
	});
});

describe("a spell that was not sold", () => {
	test("says the API's own words, or that its answer got lost", () => {
		expect(spellProblem(409, "You already own this spell")).toBe(
			"You already own this spell"
		);
		expect(spellProblem(401)).toBe("Sign in with Steam to keep this spell");
		for (const status of [null, 200, 502]) {
			expect(spellProblem(status)).toContain("never charged twice");
		}
	});
});
