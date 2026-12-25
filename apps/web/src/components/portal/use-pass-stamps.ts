"use client";

// The Pass stamps chapter of the Collector's Book for the signed-in merc:
// their claims come with the season pass answer (use-season-pass.ts).

import { bookOwnedNote, type MeState } from "../cosmetics/me-words";
import { usePublishScope } from "../shell/new-marks";
import { type SeasonPassSource, useSeasonPass } from "../use-season-pass";
import { passStampsChapter } from "./collector-book-pass-stamps";
import type { BookChapter } from "./collector-book-types";
import { bookThingIds } from "./new-things";

/** Whether the merc's stamps are known, in the words' own terms. */
function stampsState(source: SeasonPassSource, needsSteam: boolean): MeState {
	if (needsSteam) {
		return "steam";
	}
	if (source === "loading") {
		return "loading";
	}
	return source === "api" ? "ready" : "down";
}

/** The chapter for the reader, from the season pass answer. */
export function usePassStamps(authenticated: boolean): BookChapter {
	const { source, state, steam } = useSeasonPass(authenticated);
	const stands = stampsState(source, steam !== null);
	const ready = authenticated && stands === "ready";
	const chapter = passStampsChapter(
		new Set(ready ? state?.items : []),
		state?.theme ?? null,
		bookOwnedNote(authenticated, stands)
	);
	// The stamps collected, for the "!" marks, once the pass has answered.
	usePublishScope("book:pass-stamps", ready ? bookThingIds(chapter) : null);
	return chapter;
}
