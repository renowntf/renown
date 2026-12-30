import { beforeAll, describe, expect, test } from "bun:test";
import {
	australiums,
	COSMETIC_CATALOG,
	DEFAULT_SEASON,
	LAUNCH_UPDATE,
	silentNoisemaker,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { parseItem } from "../cosmetics/parse-cosmetics";
import type { CosmeticItem } from "../cosmetics/types";
import type { Detail as DetailType } from "./locker-view-detail";

// The Items detail names an item's season key from the season config: the
// launch update's items read The Foundry, the running season's items its
// label, and any other key nothing, never a season number built from the key
// (naming rule of 8 Dec 2026). Example data only.

let Detail: typeof DetailType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ Detail } = await import("./locker-view-detail"));
}, 30_000);

const SEASON_NUMBER = /season \d/i;
const KIND_LINE = /<p class="lk-detail__kind">(.*?)<\/p>/;

/** A launch-era item of the shared catalog, as the site reads it. */
function launchItem(): CosmeticItem {
	const entry = COSMETIC_CATALOG.find(
		(candidate) => candidate.season === LAUNCH_UPDATE.seasonKey
	);
	const item = parseItem(entry);
	if (!item) {
		throw new Error("No launch-era item in the catalog");
	}
	return item;
}

function noAction(): void {
	// The detail is only drawn here.
}

/** The detail of an item the merc owns, in their Loadout or the Store. */
function ownedHtml(
	item: CosmeticItem,
	equipped: boolean,
	mode: "locker" | "shop"
): string {
	return renderToStaticMarkup(
		<Detail
			authenticated
			bars={0}
			busy={false}
			equipped={equipped}
			item={item}
			meReady="ready"
			mine
			mode={mode}
			note={null}
			onBuy={noAction}
			onEquip={noAction}
			onPlay={noAction}
			season={DEFAULT_SEASON}
		/>
	).replaceAll("<!-- -->", "");
}

/** The detail of an item in the Store, signed out. */
function detailHtml(item: CosmeticItem): string {
	return renderToStaticMarkup(
		<Detail
			authenticated={false}
			bars={0}
			busy={false}
			equipped={false}
			item={item}
			meReady="ready"
			mine={false}
			note={null}
			onBuy={noAction}
			onEquip={noAction}
			onPlay={noAction}
			season={DEFAULT_SEASON}
		/>
	).replaceAll("<!-- -->", "");
}

/** The detail's kind line, where the season's words go. */
function kindLine(item: CosmeticItem): string {
	return detailHtml(item).match(KIND_LINE)?.[1] ?? "";
}

describe("an Australium weapon says which copies do not turn gold", () => {
	test("the Rocket Launcher names the plain stock one", () => {
		const item = parseItem(
			australiums.find((entry) => entry.weapon === "rocket-launcher")
		);
		if (!item) {
			throw new Error("No Australium Rocket Launcher in the catalog");
		}
		expect(detailHtml(item)).toContain(
			"Does not turn gold: the plain stock one, the Festive one"
		);
	});
});

describe("a Noise Maker without a sound (renown#672)", () => {
	const silent = () => {
		const item = parseItem(COSMETIC_CATALOG.find(silentNoisemaker));
		if (!item) {
			throw new Error("Every Noise Maker has a sound: this test can go");
		}
		return item;
	};

	test("has no price and nothing to buy, and promises nothing", () => {
		const html = detailHtml(silent());
		expect(html).toContain("Not for sale until it makes a sound");
		expect(html).not.toContain("Buy");
		expect(html).not.toContain("Mann Co. Catalog");
		expect(html).not.toContain("Sign in to equip it");
	});

	test("who owns one still equips it", () => {
		expect(ownedHtml(silent(), false, "locker")).toContain(">Equip</button>");
	});
});

describe("an owned Australium weapon is worn and taken off like a slot item", () => {
	const gold = () => {
		const item = parseItem(
			australiums.find((entry) => entry.weapon === "black-box")
		);
		if (!item) {
			throw new Error("No Australium Black Box in the catalog");
		}
		return item;
	};

	test("the Loadout has Unequip while it is on, Equip once it is off", () => {
		expect(ownedHtml(gold(), true, "locker")).toContain(">Unequip</button>");
		expect(ownedHtml(gold(), false, "locker")).toContain(">Equip</button>");
	});

	test("the Store leads to the Loadout", () => {
		expect(ownedHtml(gold(), true, "shop")).toContain(
			"Yours, and you are wearing it."
		);
		expect(ownedHtml(gold(), false, "shop")).toContain(
			"Wear it in your Loadout</button>"
		);
	});
});

describe("the Items detail names the season key from the season config", () => {
	test("a launch-era item reads The Foundry, not a season number", () => {
		const line = kindLine(launchItem());
		expect(line).toContain(` · ${LAUNCH_UPDATE.shortName}`);
		expect(line).not.toMatch(SEASON_NUMBER);
	});

	test("an item of the running season reads its label", () => {
		const line = kindLine({ ...launchItem(), season: DEFAULT_SEASON.id });
		expect(line).toContain(` · ${DEFAULT_SEASON.label}`);
	});

	test("any other key shows nothing", () => {
		const line = kindLine({ ...launchItem(), season: "season-7" });
		expect(line).not.toMatch(SEASON_NUMBER);
		expect(line).not.toContain("season-7");
		expect(line).not.toContain(LAUNCH_UPDATE.shortName);
	});
});
