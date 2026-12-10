// How an item is had, from the API: its quality, and its source (free,
// earned, or a price in Australium bars).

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

/** A price in Australium bars as a source: nothing to pay reads as free. */
function barsSource(bars: number): CosmeticSource {
	return bars === 0 ? { kind: "free" } : { bars, kind: "bars" };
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
		const bars = count(source.bars ?? source.price ?? source.cost);
		if (bars !== undefined) {
			return barsSource(bars);
		}
	}
	if (raw.free === true) {
		return { kind: "free" };
	}
	const how = text(raw.earnedBy, raw.earned, raw.how, raw.unlock);
	if (how && how !== "true") {
		return { how, kind: "earned" };
	}
	const bars = count(raw.priceBars ?? raw.bars ?? raw.price ?? raw.cost);
	if (bars !== undefined) {
		return barsSource(bars);
	}
	return raw.earned === true
		? { how: "Earned", kind: "earned" }
		: { kind: "free" };
}
