"use client";

// The Items screen's own sources of new things (shell/new-marks.ts): the
// robot heads, the medals and the robots come from their own APIs, so each
// is told once it has answered (the backpack's other items, the Book's
// spells, tokens and stamps are told by shell/marks-sources.tsx). Years of
// service wait for the enlistment, so a late answer is not "new".

import { usePublishScope } from "../shell/new-marks";
import type { CollectorBookData } from "./collector-book-types";
import type { BackpackItem } from "./items-backpack";
import { bookThingIds } from "./new-things";

export function usePublishItemsMarks({
	book,
	heads,
	medals,
	robots,
}: {
	book: CollectorBookData;
	/** The robot heads once their API answered, else null. */
	heads: readonly BackpackItem[] | null;
	/** True once the medals chapter is the player's own. */
	medals: boolean;
	/** True once the robot log answered. */
	robots: boolean;
}) {
	const chapter = (id: string) =>
		book.chapters.find((entry) => entry.id === id);
	usePublishScope("heads", heads ? heads.map((item) => item.id) : null);
	usePublishScope(
		"book:medals",
		medals ? bookThingIds(chapter("medals")) : null
	);
	usePublishScope(
		"book:robots",
		robots ? bookThingIds(chapter("robots")) : null
	);
}
