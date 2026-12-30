// Where each site's label goes on the field map: a photo pin for a site of the
// chosen playlist, a name for any other one. Which maps are on changes with
// the rotation, so the places are worked out here: every label as near its dot
// as it can be, and none over another label, the title or the robot.
//
// All of it is in map units (the sheet is 1000 x 700), and the labels' own
// sizes are shares of the sheet's width (styles/play/map-pins.css), so one
// answer holds for a map of any width. A phone's labels take a larger share of
// its small map, so the phone has an answer of its own. The sizes below have
// to match that stylesheet.

import type { CSSProperties } from "react";

import type { Point } from "./field-map-sheet";

/** A site on the map, and what its label has to hold. */
export interface LabelSite {
	at: Point;
	/** How many coins of other playlists stand after its name. */
	coins: number;
	id: string;
	/** A site of the chosen playlist: a photo with the name under it. */
	lit: boolean;
	name: string;
	/** The "Next" tag stands after its name. */
	next: boolean;
}

/** The middle of a label, in map units, and whether it stands so far from its
 * dot that a line has to join the two. */
export interface LabelPlace {
	led: boolean;
	x: number;
	y: number;
}

export type SheetSize = "phone" | "wide";

interface Box {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

interface SizeRules {
	coin: number;
	/** The space kept free between two labels. */
	gap: number;
	next: number;
	/** A name: its letters, the paper round them, and its height. */
	nameFont: number;
	namePad: number;
	nameTall: number;
	/** A photo pin: its letters, the paper beside the photo, its least width
	 * and its height. */
	photoFont: number;
	photoPad: number;
	photoTall: number;
	photoWide: number;
	/** How far from its dot a label may go, and in what steps. */
	reach: number;
	robot: Box;
	step: number;
	titleFont: number;
	titlePad: number;
	titleTall: number;
}

export const LABEL_SIZES: Readonly<Record<SheetSize, SizeRules>> = {
	phone: {
		coin: 0,
		gap: 7,
		nameFont: 30,
		namePad: 20,
		nameTall: 40,
		next: 0,
		photoFont: 30,
		photoPad: 18,
		photoTall: 132,
		photoWide: 166,
		reach: 210,
		robot: { bottom: 672, left: 824, right: 972, top: 462 },
		step: 15,
		titleFont: 41,
		titlePad: 92,
		titleTall: 72,
	},
	wide: {
		coin: 19,
		gap: 8,
		nameFont: 15.5,
		namePad: 14,
		nameTall: 25,
		next: 46,
		photoFont: 15.5,
		photoPad: 12,
		photoTall: 98,
		photoWide: 124,
		reach: 143,
		robot: { bottom: 670, left: 772, right: 970, top: 386 },
		step: 11,
		titleFont: 27,
		titlePad: 66,
		titleTall: 52,
	},
};

/** The sheet's own paper margin: a label may lean on it, not leave it. */
const EDGE = 12;
const WIDE = 1000;
const TALL = 700;
/** Where the title's paper label starts (map-title.css). */
const TITLE_AT = { left: 24, top: 30 } as const;
/** The compass rose, in the corner over Teufort. */
const ROSE: Box = { bottom: 136, left: 880, right: 960, top: 56 };
/** From this far off its dot a label gets a line to it. */
const LED_FROM = 16;

const WIDE_LETTERS = /[MW]/g;
const THIN_LETTERS = /[I1' .-]/g;

/** About how wide a name is in the site's TF2 fonts, a little on the wide
 * side: a letter is 0.7 of the font size, an M or W more, an I less. */
export function nameWidth(name: string, font: number): number {
	const text = name.toUpperCase();
	const wide = text.match(WIDE_LETTERS)?.length ?? 0;
	const thin = text.match(THIN_LETTERS)?.length ?? 0;
	return (wide * 0.92 + thin * 0.4 + (text.length - wide - thin) * 0.7) * font;
}

/** How wide and tall a site's label is, in map units. */
export function labelSize(
	site: LabelSite,
	size: SheetSize
): { tall: number; wide: number } {
	const rules = LABEL_SIZES[size];
	if (site.lit) {
		return {
			tall: rules.photoTall,
			wide: Math.max(
				rules.photoWide,
				nameWidth(site.name, rules.photoFont) + rules.photoPad
			),
		};
	}
	return {
		tall: rules.nameTall,
		wide:
			nameWidth(site.name, rules.nameFont) +
			rules.namePad +
			site.coins * rules.coin +
			(site.next ? rules.next : 0),
	};
}

function titleBox(title: string, rules: SizeRules): Box {
	return {
		bottom: TITLE_AT.top + rules.titleTall,
		left: TITLE_AT.left,
		right: TITLE_AT.left + nameWidth(title, rules.titleFont) + rules.titlePad,
		top: TITLE_AT.top,
	};
}

function boxAt(x: number, y: number, wide: number, tall: number): Box {
	return {
		bottom: y + tall / 2,
		left: x - wide / 2,
		right: x + wide / 2,
		top: y - tall / 2,
	};
}

/** The area two boxes share when each keeps `gap` free round it. */
function shared(a: Box, b: Box, gap: number): number {
	const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left) + gap;
	const tall = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + gap;
	return wide > 0 && tall > 0 ? wide * tall : 0;
}

/** How far a dot is from the nearest edge of a box; 0 when it is under it. */
function distance([x, y]: Point, box: Box): number {
	return Math.hypot(
		Math.max(box.left - x, 0, x - box.right),
		Math.max(box.top - y, 0, y - box.bottom)
	);
}

interface Spot extends LabelPlace {
	box: Box;
	/** What is wrong with it whatever the other labels do. */
	cost: number;
}

/** Every place a site's label could go, the best one first. */
function spotsOf(
	site: LabelSite,
	sites: readonly LabelSite[],
	title: Box,
	size: SheetSize
): Spot[] {
	const rules = LABEL_SIZES[size];
	const { tall, wide } = labelSize(site, size);
	const [atX, atY] = site.at;
	const spots: Spot[] = [];
	for (let dx = -rules.reach; dx <= rules.reach; dx += rules.step) {
		for (let dy = -rules.reach; dy <= rules.reach; dy += rules.step) {
			const x = Math.min(
				Math.max(atX + dx, EDGE + wide / 2),
				WIDE - EDGE - wide / 2
			);
			const y = Math.min(
				Math.max(atY + dy, EDGE + tall / 2),
				TALL - EDGE - tall / 2
			);
			const box = boxAt(x, y, wide, tall);
			const away = distance(site.at, box);
			let cost = away * 2 + Math.hypot(x - atX, y - atY) * 0.4;
			// A name stands beside its dot, best of all under it. A photo is
			// pinned over it.
			if (!site.lit) {
				cost += away < 8 ? 60 : 0;
				cost += y < atY ? 8 : 0;
			}
			cost += shared(box, title, rules.gap) > 0 ? 9000 : 0;
			cost += shared(box, rules.robot, 0) > 0 ? 700 : 0;
			cost += shared(box, ROSE, 0) > 0 ? 60 : 0;
			for (const other of sites) {
				if (other !== site && distance(other.at, box) < 9) {
					cost += 130;
				}
			}
			spots.push({ box, cost, led: away > LED_FROM, x, y });
		}
	}
	return spots.sort((a, b) => a.cost - b.cost);
}

function clash(box: Box, others: readonly (Spot | undefined)[], gap: number) {
	let cost = 0;
	for (const other of others) {
		const area = other ? shared(box, other.box, gap) : 0;
		cost += area > 0 ? 3000 + area : 0;
	}
	return cost;
}

/** The labels put down one by one in this order, then each moved to its best
 * place among the others until none moves. */
function settle(
	order: readonly number[],
	spots: readonly (readonly Spot[])[],
	gap: number
): { cost: number; placed: Spot[] } {
	const placed: (Spot | undefined)[] = spots.map(() => undefined);
	let cost = 0;
	for (let pass = 0; pass < 12; pass += 1) {
		let moved = false;
		cost = 0;
		for (const index of order) {
			const before = placed[index];
			placed[index] = undefined;
			let best: Spot | undefined;
			let least = Number.POSITIVE_INFINITY;
			for (const spot of spots[index] ?? []) {
				// They come sorted: no later one can be better.
				if (spot.cost >= least) {
					break;
				}
				const total = spot.cost + clash(spot.box, placed, gap);
				if (total < least) {
					best = spot;
					least = total;
				}
			}
			placed[index] = best;
			moved ||= best !== before;
			cost += least;
		}
		if (!moved) {
			break;
		}
	}
	return { cost, placed: placed.filter((spot): spot is Spot => !!spot) };
}

/** Where every site's label goes, by the site's id. */
export function placeLabels(
	sites: readonly LabelSite[],
	title: string,
	size: SheetSize
): ReadonlyMap<string, LabelPlace> {
	const rules = LABEL_SIZES[size];
	const head = titleBox(title, rules);
	const spots = sites.map((site) => spotsOf(site, sites, head, size));
	const all = sites.map((_, index) => index);
	// The photos are the largest: they go down first. A full map can lock one
	// label in, so a few orders are tried and the calmest map wins.
	const byX = (a: number, b: number) =>
		(sites[a]?.at[0] ?? 0) - (sites[b]?.at[0] ?? 0);
	const byY = (a: number, b: number) =>
		(sites[a]?.at[1] ?? 0) - (sites[b]?.at[1] ?? 0);
	const photos = (a: number, b: number) =>
		Number(sites[b]?.lit ?? false) - Number(sites[a]?.lit ?? false);
	const orders = [byX, byY, (a: number, b: number) => byX(b, a)].map((by) =>
		all.toSorted((a, b) => photos(a, b) || by(a, b))
	);
	let best = settle(orders[0] ?? all, spots, rules.gap);
	for (const order of orders.slice(1)) {
		const next = settle(order, spots, rules.gap);
		if (next.cost < best.cost) {
			best = next;
		}
	}
	return new Map(
		sites.map((site, index) => {
			const spot = best.placed[index];
			return [
				site.id,
				spot
					? { led: spot.led, x: spot.x, y: spot.y }
					: { led: false, x: site.at[0], y: site.at[1] },
			];
		})
	);
}

/** Where one site's label goes on the wide sheet and on the phone's. */
export type LabelSpot = Readonly<Record<SheetSize, LabelPlace>>;

/** The answers worked out so far, the one used longest ago first. The site's
 * server draws the map for every visitor, each on a playlist of their own, so
 * one answer per playlist has to stay: with only the last one kept, visitors
 * on two playlists made it work the whole map out again on every page. */
const answers = new Map<string, ReadonlyMap<string, LabelSpot>>();

/** Room for every playlist, this rotation and the last. */
const MOST_ANSWERS = 32;

/** Every label's place on both sheets. The answers are kept: the map draws
 * again far more often than the rotation changes. */
export function labelSpots(
	sites: readonly LabelSite[],
	title: string
): ReadonlyMap<string, LabelSpot> {
	const key = JSON.stringify([title, sites]);
	const known = answers.get(key);
	if (known) {
		answers.delete(key);
		answers.set(key, known);
		return known;
	}
	const wide = placeLabels(sites, title, "wide");
	const phone = placeLabels(sites, title, "phone");
	const spots = new Map<string, LabelSpot>();
	for (const { at, id } of sites) {
		const dot = { led: false, x: at[0], y: at[1] };
		spots.set(id, {
			phone: phone.get(id) ?? dot,
			wide: wide.get(id) ?? dot,
		});
	}
	answers.set(key, spots);
	for (const oldest of answers.keys()) {
		if (answers.size <= MOST_ANSWERS) {
			break;
		}
		answers.delete(oldest);
	}
	return spots;
}

/** A label's place as CSS percentages of the sheet, one pair for each size
 * (styles/play/map-pins.css picks). */
export function spotStyle({ phone, wide }: LabelSpot): CSSProperties {
	return {
		"--x": `${(wide.x / 10).toFixed(2)}%`,
		"--y": `${(wide.y / 7).toFixed(2)}%`,
		"--phone-x": `${(phone.x / 10).toFixed(2)}%`,
		"--phone-y": `${(phone.y / 7).toFixed(2)}%`,
	} as CSSProperties;
}
