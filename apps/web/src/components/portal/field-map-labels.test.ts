import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
	LABEL_SIZES,
	type LabelSite,
	labelSize,
	labelSpots,
	placeLabels,
	type SheetSize,
	spotStyle,
} from "./field-map-labels";
import { SITES, SPARE_SITES } from "./field-map-sheet";

const SIZES: readonly SheetSize[] = ["wide", "phone"];
const MIN_WIDTH = /min-width: ([\d.]+)cqw/g;

/** Long names on every spare spot, as in the fullest rotation. */
const SPARE_NAMES = [
	"Spacepost",
	"Underworld",
	"Waterfront",
	"Area 52",
	"Coastrock",
	"Meltdown",
	"New Normandy",
	"Thundermountain",
];

function sitesWith(
	lit: readonly string[],
	spares: number
): readonly LabelSite[] {
	const fixed = Object.entries(SITES).map(([id, at]) => ({
		at,
		coins: 1,
		id,
		lit: lit.includes(id),
		name: id.slice(id.indexOf("_") + 1).replace("_", " "),
		next: false,
	}));
	const extra = SPARE_SITES.slice(0, spares).map((at, index) => ({
		at,
		coins: 1,
		id: `spare_${index}`,
		lit: lit.includes(`spare_${index}`),
		name: SPARE_NAMES[index] ?? "Site",
		next: false,
	}));
	return [...fixed, ...extra];
}

/** The pairs of labels that cover each other by more than a unit. */
function covered(sites: readonly LabelSite[], title: string, size: SheetSize) {
	const places = placeLabels(sites, title, size);
	const boxes = sites.map((site) => {
		const { tall, wide } = labelSize(site, size);
		const place = places.get(site.id) ?? { x: 0, y: 0 };
		return {
			bottom: place.y + tall / 2,
			id: site.id,
			left: place.x - wide / 2,
			right: place.x + wide / 2,
			top: place.y - tall / 2,
		};
	});
	return boxes.flatMap((a, index) =>
		boxes
			.slice(0, index)
			.filter(
				(b) =>
					Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
					Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
			)
			.map((b) => `${a.id} over ${b.id}`)
	);
}

describe("the field map's labels", () => {
	const rotations: readonly (readonly [string, readonly string[], number])[] = [
		["Missions", ["cp_badlands", "cp_foundry", "spare_0", "spare_1"], 4],
		["Raid", ["mvm_coaltown", "mvm_decoy"], 4],
		["Invasion", ["cp_foundry", "koth_viaduct", "pl_upward"], 4],
		["Gauntlet", ["mvm_bigrock", "mvm_decoy", "mvm_mannworks"], 8],
		["Expeditions", ["mvm_mannhattan", "spare_0", "spare_1"], 8],
	];
	for (const [title, lit, spares] of rotations) {
		for (const size of SIZES) {
			test(`${title}: no label covers another on the ${size} map`, () => {
				expect(covered(sitesWith(lit, spares), title, size)).toEqual([]);
			});
		}
	}

	test("every label stays on the sheet", () => {
		const sites = sitesWith(["ctf_2fort", "mvm_rottenburg"], 8);
		for (const size of SIZES) {
			const places = placeLabels(sites, "Blitz", size);
			for (const site of sites) {
				const { tall, wide } = labelSize(site, size);
				const { x, y } = places.get(site.id) ?? { x: -1, y: -1 };
				expect(x - wide / 2).toBeGreaterThanOrEqual(0);
				expect(x + wide / 2).toBeLessThanOrEqual(1000);
				expect(y - tall / 2).toBeGreaterThanOrEqual(0);
				expect(y + tall / 2).toBeLessThanOrEqual(700);
			}
		}
	});

	test("the same sites get the same answer, for the wide map and the phone", () => {
		const sites = sitesWith(["mvm_decoy"], 2);
		const spots = labelSpots(sites, "Raid");
		expect(labelSpots(sites, "Raid")).toBe(spots);
		const spot = spots.get("mvm_decoy");
		expect(spot).toBeDefined();
		if (spot) {
			expect(Object.keys(spotStyle(spot))).toEqual([
				"--x",
				"--y",
				"--phone-x",
				"--phone-y",
			]);
		}
	});

	test("visitors on different playlists do not push out each other's answer", () => {
		const sites = sitesWith(["mvm_decoy"], 2);
		const raid = labelSpots(sites, "Raid");
		const blitz = labelSpots(sites, "Blitz");
		expect(labelSpots(sites, "Raid")).toBe(raid);
		expect(labelSpots(sites, "Blitz")).toBe(blitz);
	});

	test("the photo pin's width is the one in the stylesheet", () => {
		const css = readFileSync(
			join(import.meta.dir, "../../styles/play/map-pins.css"),
			"utf8"
		);
		const widths = [...css.matchAll(MIN_WIDTH)].map((match) =>
			Math.round(Number(match[1]) * 10)
		);
		expect(widths).toEqual([
			LABEL_SIZES.wide.photoWide,
			LABEL_SIZES.phone.photoWide,
		]);
	});
});
