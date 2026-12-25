// The cosmetics chapters of the Collector's Book (Hats, Paints, Unusuals),
// printed in the browser from the Mann Co. Catalog and the merc's backpack.

import { formatBars } from "@renown/game-data";

import { bookOwnedNote, meStateOf } from "../cosmetics/me-words";
import {
	type CosmeticItem,
	QUALITY_COLORS,
	QUALITY_WORDS,
	UNUSUAL_EFFECT_IDS,
} from "../cosmetics/types";
import {
	type Answer,
	useCosmeticCatalog,
	useMyCosmetics,
} from "../cosmetics/use-cosmetics";
import { usePublishScope } from "../shell/new-marks";
import type { SoundId } from "../sound";
import { CLASS_ORDER, printedChapters } from "./collector-book-helpers";
import type {
	BookChapter,
	BookItem,
	BookSet,
	CollectorBookData,
	CosmeticChapterKind,
	CosmeticChapterSpec,
} from "./collector-book-types";
import { bookThingIds } from "./new-things";
import { usePublishOwnedCosmetics } from "./owned-cosmetic-marks";
import { CLASS_ICON_URLS } from "./shared";
import { usePassStamps } from "./use-pass-stamps";

const COSMETIC_CHAPTERS: readonly CosmeticChapterSpec[] = [
	{
		blurb:
			"Real TF2 hats for your avatar and your merc, bought with the Australium bars you earn. Every class has its own shelf, and a few hats fit everyone.",
		id: "hats",
		kind: "hat",
		label: "Hats",
	},
	{
		blurb:
			"TF2's own paint cans, for your name and for your hats. The plain cans cost under 9 Australium bars, the bold ones 9 or more, and the rarest are never sold.",
		id: "paints",
		kind: "paint",
		label: "Paints",
	},
	{
		blurb:
			"Never sold. Each effect is the mark of one hard feat, and it plays behind the hat you wear.",
		id: "unusuals",
		kind: "unusual",
		label: "Unusuals",
	},
];

const COSMETIC_POINTS_NOTE = "Cosmetic chapters add no Collector points.";

interface CosmeticShelf {
	id: string;
	items: CosmeticItem[];
	title: string;
}

/** A plain paint can costs less; a bold one this many bars or more. */
const BOLD_PAINT_BARS = 9;

function barsCost(item: CosmeticItem): number | undefined {
	return item.source.kind === "bars" ? item.source.bars : undefined;
}

/** Cheapest first, items not sold for bars last, catalog order otherwise. */
function byPrice(items: readonly CosmeticItem[]): CosmeticItem[] {
	const price = (item: CosmeticItem) =>
		barsCost(item) ?? Number.MAX_SAFE_INTEGER;
	return items.toSorted((a, b) => price(a) - price(b));
}

const TRAILING_STOP = /\.$/;

function cosmeticHow(item: CosmeticItem): string {
	const { source } = item;
	if (source.kind === "bars") {
		return `${formatBars(source.bars)} at the Mann Co. Catalog.`;
	}
	if (source.kind === "earned") {
		return `Earned by: ${source.how.replace(TRAILING_STOP, "")}.`;
	}
	return "Free for every merc.";
}

/** The class a catalog class name means, in the Book's own spelling. */
function classNamed(name: string): (typeof CLASS_ORDER)[number] | undefined {
	const key = name.trim().toLowerCase();
	return CLASS_ORDER.find((entry) => entry.toLowerCase() === key);
}

/** The hats a class wears alone, one shelf per class, then the all-class
 *  hats. A hat for a few classes sits on the shelf of the first. */
function hatShelves(items: readonly CosmeticItem[]): CosmeticShelf[] {
	const shelves: CosmeticShelf[] = CLASS_ORDER.map((className) => ({
		id: `hats-${className.toLowerCase()}`,
		items: [],
		title: className,
	}));
	const everyone: CosmeticShelf = {
		id: "hats-all-class",
		items: [],
		title: "All classes",
	};
	for (const item of items) {
		const classes = (item.classes ?? []).map(classNamed).filter(Boolean);
		const shelf =
			classes.length === 0 || classes.length >= CLASS_ORDER.length
				? everyone
				: shelves.find((entry) => entry.title === classes[0]);
		(shelf ?? everyone).items.push(item);
	}
	return [...shelves, everyone];
}

/** Paint cans by what they cost: under 9 bars, 9 or more, and the rare ones
 *  (Team Spirit, Australium, anything earned) that the catalog prices apart. */
function paintShelves(items: readonly CosmeticItem[]): CosmeticShelf[] {
	const rare = (item: CosmeticItem) =>
		item.source.kind !== "bars" || item.color === "team" || item.shine === true;
	const sorted = byPrice(items);
	return [
		{
			id: "paints-plain",
			items: sorted.filter(
				(item) => !rare(item) && (barsCost(item) ?? 0) < BOLD_PAINT_BARS
			),
			title: "Plain cans",
		},
		{
			id: "paints-bold",
			items: sorted.filter(
				(item) => !rare(item) && (barsCost(item) ?? 0) >= BOLD_PAINT_BARS
			),
			title: "Bold cans",
		},
		{
			id: "paints-rare",
			items: sorted.filter(rare),
			title: "Rare and earned",
		},
	];
}

const DRAWN_EFFECTS = new Set<string>(UNUSUAL_EFFECT_IDS);

/** Whether the site draws an unusual effect, or only the server plays it. */
function drawnOnSite(item: CosmeticItem): boolean {
	return Boolean(item.effect && DRAWN_EFFECTS.has(item.effect));
}

/** Unusual effects: the ones the site draws, then the ones that so far only
 *  play in the server. */
function unusualShelves(items: readonly CosmeticItem[]): CosmeticShelf[] {
	return [
		{
			id: "unusuals-site",
			items: items.filter(drawnOnSite),
			title: "Drawn on the site",
		},
		{
			id: "unusuals-server",
			items: items.filter((item) => !drawnOnSite(item)),
			title: "Seen in the server",
		},
	];
}

const COSMETIC_SHELVES: Record<
	CosmeticChapterKind,
	(items: readonly CosmeticItem[]) => CosmeticShelf[]
> = {
	hat: hatShelves,
	paint: paintShelves,
	unusual: unusualShelves,
};

const COSMETIC_SOUNDS: Record<CosmeticChapterKind, SoundId> = {
	hat: "item-pick",
	paint: "item-bottle",
	unusual: "item-medal",
};

/** The grey line under a cosmetic's name. */
function cosmeticKindLine(item: CosmeticItem, kind: CosmeticChapterKind) {
	const quality =
		item.quality === "unique" || item.quality === "unusual"
			? ""
			: `${QUALITY_WORDS[item.quality]} `;
	if (kind === "paint") {
		return `${quality}Paint can`;
	}
	if (kind === "unusual") {
		return `${quality}Unusual effect`;
	}
	const classes = (item.classes ?? []).map(classNamed).filter(Boolean);
	if (classes.length === 0 || classes.length >= CLASS_ORDER.length) {
		return `${quality}All-class hat`;
	}
	return `${quality}${classes.length === 1 ? classes[0] : "Multi-class"} hat`;
}

/** A Hats, Paints or Unusuals chapter, printed from the Mann Co. Catalog and
 *  the merc's backpack, or null while the Catalog has none of its items.
 *  Cosmetics are worth no Collector points yet. */
function cosmeticChapter(
	spec: CosmeticChapterSpec,
	catalog: Answer<readonly CosmeticItem[]>,
	owned: ReadonlySet<string>,
	notes: readonly string[]
): BookChapter | null {
	const base = {
		blurb: spec.blurb,
		cosmetic: true,
		id: spec.id,
		label: spec.label,
		notes,
	};
	const items =
		catalog.status === "ready"
			? catalog.data.filter((item) => item.kind === spec.kind)
			: [];
	if (items.length === 0) {
		return null;
	}
	let number = 0;
	const sets: BookSet[] = COSMETIC_SHELVES[spec.kind](items)
		.filter((shelf) => shelf.items.length > 0)
		.map((shelf) => ({
			id: shelf.id,
			items: shelf.items.map((item): BookItem => {
				number += 1;
				const classes = (item.classes ?? []).map(classNamed);
				const firstClass =
					classes.length < CLASS_ORDER.length
						? classes.find(Boolean)
						: undefined;
				const serverOnly = spec.kind === "unusual" && !drawnOnSite(item);
				return {
					cosmetic: {
						classIcon:
							spec.kind === "hat" && firstClass
								? CLASS_ICON_URLS[firstClass.toLowerCase()]
								: undefined,
						color: item.color,
						effect: item.effect,
						kind: spec.kind,
						shine: item.shine,
					},
					cost: barsCost(item),
					detail: serverOnly
						? `${item.blurb} The effect plays above your merc in game; this page shows the item without it.`
						: item.blurb,
					how: cosmeticHow(item),
					id: `cosmetic-${item.id}`,
					image: item.image,
					kind: cosmeticKindLine(item, spec.kind),
					label: item.name,
					number,
					owned: owned.has(item.id),
					points: 0,
					sound: COSMETIC_SOUNDS[spec.kind],
					tone: QUALITY_COLORS[item.quality] ?? QUALITY_COLORS.unique,
				};
			}),
			title: shelf.title,
		}));
	return { ...base, sets };
}

/** The Book's chapters with the Pass stamps and the cosmetics chapters added,
 *  only those with items (printedChapters). They read the season pass, the
 *  catalog and the merc's backpack here, in the browser. Signed out, every cosmetic shows as missing. */
export function useBookChapters(
	book: CollectorBookData,
	authenticated: boolean
): readonly BookChapter[] {
	const catalog = useCosmeticCatalog();
	const { answer: mine } = useMyCosmetics(authenticated);
	const passStamps = usePassStamps(authenticated);
	const owned = new Set<string>(
		authenticated && mine.status === "ready" ? mine.data.owned : []
	);
	const backpackNote = bookOwnedNote(authenticated, meStateOf(mine));
	const cosmeticNotes = backpackNote
		? [backpackNote, COSMETIC_POINTS_NOTE]
		: [COSMETIC_POINTS_NOTE];
	const cosmetics = COSMETIC_CHAPTERS.map((spec) =>
		cosmeticChapter(spec, catalog, owned, cosmeticNotes)
	);
	// The hats, paints and unusuals collected, for the "!" marks, once both
	// answers are in (shell/new-marks.ts).
	usePublishOwnedCosmetics(authenticated);
	usePublishScope(
		"book:cosmetics",
		authenticated && catalog.status === "ready" && mine.status === "ready"
			? cosmetics.flatMap((chapter) => bookThingIds(chapter ?? undefined))
			: null
	);
	return printedChapters([...book.chapters, passStamps, ...cosmetics]);
}
