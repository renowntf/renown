// The rules of the phone section bar (section-tab-bar.tsx), kept apart from
// the markup so they can be tested on their own: which tabs get a slot in
// the bar, which go behind More, and which section is the one on screen.

import type { ReactNode } from "react";

/** One section of a long page, as the phone bar shows it. */
export interface SectionTab {
	/** The icon: a filled glyph from the site's own set. */
	icon: ReactNode;
	/** The id of the element the tab scrolls to. */
	id: string;
	/** The short word under the icon in the bar. */
	label: string;
	/** The longer name the More sheet shows; the label when absent. */
	title?: string;
}

/** Five slots fit a phone's width with room for a thumb on each. */
export const DEFAULT_SLOTS = 5;

export interface SplitTabs {
	/** Tabs with a slot of their own, in the order given. */
	bar: readonly SectionTab[];
	/** Tabs behind the More slot, in the order given. Empty when all fit. */
	more: readonly SectionTab[];
}

/**
 * Splits the tabs, most important first, into the bar and the More sheet.
 * When they all fit, every tab gets a slot and there is no More. Otherwise
 * the last slot is More and holds the rest.
 */
export function splitSectionTabs(
	tabs: readonly SectionTab[],
	slots: number = DEFAULT_SLOTS
): SplitTabs {
	const room = Math.max(2, Math.floor(slots));
	if (tabs.length <= room) {
		return { bar: tabs, more: [] };
	}
	return { bar: tabs.slice(0, room - 1), more: tabs.slice(room - 1) };
}

/** The tab behind More that is on screen, if the one on screen is there. */
export function activeMoreTab(
	more: readonly SectionTab[],
	activeId: string | null
): SectionTab | null {
	return more.find((tab) => tab.id === activeId) ?? null;
}

/** Where a section's top edge is, from the top of the window. */
export interface SectionTop {
	id: string;
	top: number;
}

/**
 * The section on screen: the last one whose top has passed the reading
 * line, or the first one while none has. Once the page is scrolled to its
 * end, the last section counts as on screen even when it is too short to
 * reach the line.
 */
export function activeSection(
	tops: readonly SectionTop[],
	line: number,
	atBottom = false
): string | null {
	const sorted = [...tops].sort((a, b) => a.top - b.top);
	if (sorted.length === 0) {
		return null;
	}
	if (atBottom) {
		return sorted.at(-1)?.id ?? null;
	}
	let found = sorted[0]?.id ?? null;
	for (const section of sorted) {
		if (section.top <= line) {
			found = section.id;
		}
	}
	return found;
}

/** True when both lists hold the same ids in the same order. */
export function sameIds(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}
