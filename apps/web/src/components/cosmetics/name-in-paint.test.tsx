import { beforeAll, describe, expect, test } from "bun:test";
import { COSMETIC_CATALOG, SMISSMAS_REWARDS } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { SquadNames as SquadNamesType } from "../portal/records-parts";
import type { headlineLook as headlineLookType } from "../portal/season-pass-show";
import type { TfPaintCan as TfPaintCanType } from "../tf-backpack-art";
import { lookOf } from "./card-look";
import { nameHalves } from "./name-in-paint";
import { parseItem } from "./parse-cosmetics";
import type { CosmeticName as CosmeticNameType } from "./profile-card";
import type { CardLook, CosmeticItem } from "./types";

// Smissmas Spirit is sold as "RED and green", and a worn name is both (#674).
// Example mercs only.

let CosmeticName: typeof CosmeticNameType;
let SquadNames: typeof SquadNamesType;
let headlineLook: typeof headlineLookType;
let TfPaintCan: typeof TfPaintCanType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ CosmeticName } = await import("./profile-card"));
	({ SquadNames } = await import("../portal/records-parts"));
	({ headlineLook } = await import("../portal/season-pass-show"));
	({ TfPaintCan } = await import("../tf-backpack-art"));
}, 30_000);

const STEAM_ID = "76561198000000011";
const catalog = COSMETIC_CATALOG.map(parseItem).filter(
	(item): item is CosmeticItem => item !== null
);

/** The look of a merc who wears this paint, from the API's own catalog. */
function wearing(paint: string, displayName = "Example"): CardLook {
	return lookOf({ displayName, steamId: STEAM_ID }, { paint }, catalog);
}

describe("a name in two halves", () => {
	test("the odd character is on the left", () => {
		expect(nameHalves("Merc")).toEqual(["Me", "rc"]);
		expect(nameHalves("Medic")).toEqual(["Med", "ic"]);
		expect(nameHalves("M")).toEqual(["M", ""]);
		expect(nameHalves("")).toEqual(["", ""]);
	});

	test("no character is cut in two", () => {
		expect(nameHalves("\u00e9\u00e9\u00e9\u00e9")).toEqual([
			"\u00e9\u00e9",
			"\u00e9\u00e9",
		]);
		// One robot is two UTF-16 units.
		expect(nameHalves("\u{1f916}\u{1f916}\u{1f916}")).toEqual([
			"\u{1f916}\u{1f916}",
			"\u{1f916}",
		]);
		// A letter and its loose accent are one character.
		expect(nameHalves("ae\u0301")).toEqual(["a", "e\u0301"]);
	});
});

describe("Smissmas Spirit on the site", () => {
	test("a worn name is RED, then green", () => {
		const html = renderToStaticMarkup(
			<CosmeticName look={wearing("smissmas-paint-spirit")} />
		);
		expect(html).toContain(
			'style="color:#b8383b">Exam<span style="color:#4c6b22">ple</span></span>'
		);
	});

	test("a squad's names on the boards are too", () => {
		const html = renderToStaticMarkup(
			<SquadNames
				looks={new Map([[STEAM_ID, wearing("smissmas-paint-spirit")]])}
				squad={[{ displayName: "Example", fromStart: true, steamId: STEAM_ID }]}
			/>
		);
		expect(html).toContain(
			'<span style="color:#b8383b">Exam<span style="color:#4c6b22">ple</span></span>'
		);
	});

	test("so is the name on the pass's headline card", () => {
		const reward = SMISSMAS_REWARDS.find(
			(entry) => entry.id === "smissmas-paint-spirit"
		);
		const look = headlineLook(
			[
				{
					colors: reward?.colors ?? [],
					cosmeticId: "smissmas-paint-spirit",
					detail: "",
					headline: true,
					id: "example",
					kind: "paint",
					label: "Smissmas Spirit",
					level: 50,
					milestone: true,
					origin: "tf2",
					quality: "genuine",
					season: null,
					track: "free",
				},
			],
			"Example",
			"/example.png"
		);
		expect([look.nameColor, look.nameColor2]).toEqual(["#b8383b", "#4c6b22"]);
	});

	test("its can is half and half", () => {
		const html = renderToStaticMarkup(
			<TfPaintCan color="#b8383b" color2="#4c6b22" />
		);
		expect(html).toContain('data-two="true"');
		expect(html).toContain("--paint:#b8383b;--paint-2:#4c6b22");
	});
});

describe("every other paint stays as it was", () => {
	test("one colour, Team Spirit and Australium Gold are the plain name", () => {
		const others = catalog.filter(
			(item) => item.kind === "paint" && item.id !== "smissmas-paint-spirit"
		);
		expect(others.length).toBeGreaterThan(5);
		for (const item of others) {
			const look = wearing(item.id);
			expect(look.nameColor).toBe(item.color as string);
			expect(look.nameColor2).toBeUndefined();
			expect(renderToStaticMarkup(<CosmeticName look={look} />)).toContain(
				">Example</span>"
			);
		}
		expect(
			renderToStaticMarkup(<TfPaintCan color="#cf7336" />)
		).not.toContain("data-two");
	});

	test("Team Spirit never takes a second colour", () => {
		const look = {
			displayName: "Example",
			nameColor: "team",
			nameColor2: "#4c6b22",
		};
		expect(renderToStaticMarkup(<CosmeticName look={look} />)).toContain(
			">Example</span>"
		);
	});
});
