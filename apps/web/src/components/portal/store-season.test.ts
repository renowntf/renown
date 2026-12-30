import { describe, expect, test } from "bun:test";

import type { CosmeticItem } from "../cosmetics/types";
import { cosmeticGoods, featuredGoods, goodsInSeason } from "./store-goods";

// The front window through the year: Smissmas goods are picked in winter only.

function background(id: string): CosmeticItem {
	return {
		blurb: "",
		id,
		image: `/${id}.webp`,
		kind: "loading",
		name: id,
		quality: "unique",
		source: { bars: 18, kind: "bars" },
	};
}

const GOODS = cosmeticGoods(
	[
		background("loading-menu-smissmas-snowfall"),
		background("lobby-menu-smissmas-tree"),
		background("lobby-menu-upward"),
	],
	"season-2"
);

function picked(theme: Parameters<typeof goodsInSeason>[1]): string[] {
	return featuredGoods(goodsInSeason(GOODS, theme), 2975, 4).map(
		(good) => good.id
	);
}

describe("the Store's front window", () => {
	test("picks no Smissmas item once winter is over", () => {
		expect(picked("foundry")).toEqual(["lobby-menu-upward"]);
		expect(picked("halloween")).toEqual(["lobby-menu-upward"]);
	});

	test("may pick them while the site wears winter", () => {
		expect(picked("winter")).toHaveLength(3);
	});
});
