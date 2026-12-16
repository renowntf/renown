import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ItemCard } from "./loadout-item-card";
import { itemFacts } from "./loadout-item-facts";

const facts = itemFacts(
	{ defindex: 15_003, position: "secondary", quality: 15, wear: 1 },
	{ paintKits: { legacy: { "15003": 12 }, names: { "12": "Backwoods Boomstick" } } }
);

describe("ItemCard", () => {
	test("a decorated weapon names its war paint and wear, not that it is equipped", () => {
		const html = renderToStaticMarkup(
			<ItemCard facts={facts} name="Backwoods Boomstick Shotgun" real={true} />
		);
		expect(html).toContain("War paint: Backwoods Boomstick");
		expect(html).toContain("Wear: Factory New");
		expect(html).not.toContain("Equipped in TF2");
		expect(html).not.toContain("ld-card__foot");
	});

	test("a stock weapon says it is TF2's own", () => {
		const html = renderToStaticMarkup(
			<ItemCard facts={[]} name="Shotgun" real={false} />
		);
		expect(html).toContain("TF2 stock");
	});
});
