// How an item is had, from the API: its quality, and its source (free,
// earned, or a price in metal read as Scrap).

import { count, type Loose, record, text } from "./parse-loose";
import type { CosmeticQuality, CosmeticSource } from "./types";

const QUALITIES: readonly CosmeticQuality[] = [
	"unique",
	"vintage",
	"genuine",
	"strange",
	"haunted",
	"collectors",
	"unusual",
];

/** An item quality; anything unknown reads as Unique. */
export function parseQuality(value: unknown): CosmeticQuality {
	const raw = text(value)
		?.toLowerCase()
		.replace(/[^a-z]/g, "");
	return QUALITIES.find((quality) => quality === raw) ?? "unique";
}

/**
 * Metal in Scrap. Reads a number of Scrap, `{ refined, reclaimed, scrap }`,
 * or text such as "2 Refined 1 Reclaimed".
 */
export function parseMetal(value: unknown): number | undefined {
	const plain = count(value);
	if (plain !== undefined) {
		return plain;
	}
	const box = record(value);
	if (box) {
		const scrapOnly = count(box.metalScrap ?? box.scrapTotal ?? box.total);
		if (scrapOnly !== undefined) {
			return scrapOnly;
		}
		const refined = count(box.refined) ?? 0;
		const reclaimed = count(box.reclaimed) ?? 0;
		const scrap = count(box.scrap) ?? 0;
		const total = refined * 9 + reclaimed * 3 + scrap;
		return "refined" in box || "reclaimed" in box || "scrap" in box
			? total
			: undefined;
	}
	if (typeof value === "string") {
		const units: [RegExp, number][] = [
			[/(\d+)\s*ref/i, 9],
			[/(\d+)\s*rec/i, 3],
			[/(\d+)\s*scrap/i, 1],
		];
		let total = 0;
		let found = false;
		for (const [pattern, worth] of units) {
			const match = value.match(pattern);
			if (match) {
				found = true;
				total += Number(match[1]) * worth;
			}
		}
		return found ? total : undefined;
	}
}

/** A price in Scrap as a source: nothing to pay reads as free. */
function metalSource(scrap: number): CosmeticSource {
	return scrap === 0 ? { kind: "free" } : { kind: "metal", scrap };
}

/** How the catalog entry `raw` is had. */
export function parseSource(raw: Loose): CosmeticSource {
	const source = record(raw.source);
	if (source) {
		const kind = text(source.kind, source.type)?.toLowerCase();
		if (kind === "free") {
			return { kind: "free" };
		}
		if (kind === "earned") {
			return {
				how: text(source.how, source.by, source.description) ?? "Earned",
				kind: "earned",
			};
		}
		const scrap = parseMetal(
			source.scrap ?? source.price ?? source.metal ?? source.cost
		);
		if (scrap !== undefined) {
			return metalSource(scrap);
		}
	}
	if (raw.free === true) {
		return { kind: "free" };
	}
	const how = text(raw.earnedBy, raw.earned, raw.how, raw.unlock);
	if (how && how !== "true") {
		return { how, kind: "earned" };
	}
	const scrap = parseMetal(
		raw.priceScrap ?? raw.scrap ?? raw.price ?? raw.metal ?? raw.cost
	);
	if (scrap !== undefined) {
		return metalSource(scrap);
	}
	return raw.earned === true
		? { how: "Earned", kind: "earned" }
		: { kind: "free" };
}
