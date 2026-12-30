// Small pure helpers shared by the Collector's Book chapters and pages.

import type { PortalSnapshot } from "@renown/game-data";
import { COLLECTOR_POINTS } from "@renown/game-data";
import type { CSSProperties } from "react";

import type { BookChapter, BookItem } from "./collector-book-types";

export const CLASS_ORDER = [
	"Scout",
	"Soldier",
	"Pyro",
	"Demoman",
	"Heavy",
	"Engineer",
	"Medic",
	"Sniper",
	"Spy",
] as const;
const NEXT_UP = 3;

export function countOwned(items: readonly BookItem[]): number {
	return items.filter((item) => item.owned).length;
}

export function chapterItems(chapter: BookChapter): readonly BookItem[] {
	return chapter.sets.flatMap((set) => set.items);
}

/**
 * The chapters the Book shows: those with items. A chapter with none (a
 * Catalog shelf that is empty or not answered yet) is not printed at all,
 * with no "coming later" divider (R-06, audit of 7 Dec 2026).
 */
export function printedChapters(
	chapters: readonly (BookChapter | null)[]
): BookChapter[] {
	return chapters.filter(
		(chapter): chapter is BookChapter =>
			chapter !== null && chapterItems(chapter).length > 0
	);
}

/** The id of a mission's clear contract, for stock and Workshop missions alike. */
export function clearContractId(missionId: string): string {
	return `mission-${missionId.replaceAll(/[^a-z0-9]+/g, "-")}-complete`;
}

/**
 * The mission contracts by id, and whether the player ever cleared a mission:
 * the API's list of cleared missions has it, or its contract is finished. The
 * contracts start over each season, and an older API sends no list.
 */
export function missionClears(
	snapshot: PortalSnapshot,
	authenticated: boolean
) {
	const contracts = new Map(
		snapshot.missionContracts.map((contract) => [contract.id, contract])
	);
	const kept = new Set(snapshot.clearedMissions);
	const isCleared = (missionId: string) => {
		if (!authenticated) {
			return false;
		}
		const contract = contracts.get(clearContractId(missionId));
		return (
			kept.has(missionId) ||
			(contract !== undefined && contract.progress >= contract.goal)
		);
	};
	return { contracts, isCleared };
}

/** Collector points of a map stamp, with its gold edge once complete. */
export function stampPoints(full: boolean): number {
	return COLLECTOR_POINTS.stamp + (full ? COLLECTOR_POINTS.stampComplete : 0);
}

/** An item's number as printed on its mount, such as "07". */
export function mountNumber(item: BookItem): string {
	return String(item.number).padStart(2, "0");
}

export function tone(color: string): CSSProperties {
	return { "--tone": color } as CSSProperties;
}

/** The items of a chapter that are closest to being collected. */
export function nextUp(chapter: BookChapter): readonly BookItem[] {
	const missing = chapterItems(chapter).filter((item) => !item.owned);
	const ratio = (item: BookItem) =>
		item.progress && item.progress.goal > 0
			? item.progress.value / item.progress.goal
			: 0;
	// Cosmetics have no progress: the cheapest one bought with bars is next,
	// then the earned ones.
	const price = (item: BookItem) =>
		item.cosmetic ? (item.cost ?? Number.MAX_SAFE_INTEGER) : 0;
	return missing
		.map((item, index) => ({ index, item }))
		.sort(
			(a, b) =>
				ratio(b.item) - ratio(a.item) ||
				price(a.item) - price(b.item) ||
				a.index - b.index
		)
		.slice(0, NEXT_UP)
		.map((entry) => entry.item);
}
