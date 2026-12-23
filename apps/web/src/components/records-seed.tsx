"use client";

// The Records hub's first answers as the server read them for this page
// (lib/records-seed-server.ts): which boards have rows, the records index and
// the run totals. With them the mission cards are in the first HTML; before,
// a phone waited for all of the site's code and then for the API before it
// even asked for the first card's photo, the page's largest paint. The
// browser asks for each of them again as it always did. Null: the server has
// no answer, and the hub waits for the browser's own.

import type {
	BoardKinds,
	MapTotalsBoard,
	TimerIndex,
} from "@renown/game-data";
import { type ReactNode, useState } from "react";

import { AnswerSeed } from "./answer-seed";
import { indexRead, mapsRead } from "./board-entities-store";
import { gateRead } from "./records-gate-store";
import type { SharedAnswer, SharedRead } from "./shared-answer";

export interface RecordsAnswers {
	index: TimerIndex | null;
	kinds: BoardKinds;
	maps: MapTotalsBoard | null;
}

function seedOf(
	answers: RecordsAnswers | null
): ReadonlyMap<object, SharedAnswer<unknown>> | null {
	if (!answers) {
		return null;
	}
	const seed = new Map<object, SharedAnswer<unknown>>();
	const add = <T,>(read: SharedRead<T>, value: T) => {
		const answer: SharedAnswer<T> = { answered: true, value };
		seed.set(read, answer);
		// In the browser only: on the server the reads are shared by every
		// request.
		if (typeof window !== "undefined") {
			read.start(answer);
		}
	};
	add(gateRead, answers.kinds);
	if (answers.index) {
		add(indexRead, answers.index);
	}
	if (answers.maps) {
		add(mapsRead, answers.maps);
	}
	return seed;
}

export function RecordsSeedProvider({
	answers,
	children,
}: {
	answers: RecordsAnswers | null;
	children: ReactNode;
}) {
	const [seed] = useState(() => seedOf(answers));
	return <AnswerSeed.Provider value={seed}>{children}</AnswerSeed.Provider>;
}
