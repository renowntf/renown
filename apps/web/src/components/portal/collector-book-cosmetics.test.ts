import { beforeAll, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import type { unusualShelves as Shelves } from "./collector-book-cosmetics";

// renown#673: no unusual effect plays in the server, so the Book's shelf of
// effects without a drawing must not say so. Example data only.

let unusualShelves: typeof Shelves;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ unusualShelves } = await import("./collector-book-cosmetics"));
}, 30_000);

test("an effect the site has no drawing of is not drawn yet, not in the server", () => {
	const drawn: CosmeticItem = {
		blurb: "",
		effect: "sunbeams",
		id: "unusual-a",
		kind: "unusual",
		name: "Example A",
		quality: "unusual",
		source: { how: "Win a run", kind: "earned" },
	};
	const undrawn = { ...drawn, effect: undefined, id: "unusual-b" };
	const shelves = unusualShelves([drawn, undrawn]);
	expect(
		shelves.map(({ items, title }) => [title, items.map((item) => item.id)])
	).toEqual([
		["Drawn on the site", ["unusual-a"]],
		["Not drawn yet", ["unusual-b"]],
	]);
});
