// Tests only: the page's shared answers (shared-answer.ts) as a test sets
// them. The server HTML of a component reads every shared answer as not yet
// answered, so a test that renders a board with rows swaps in this module:
// each read answers what the test gave it, and a read it gave nothing stays
// unanswered, as on a page whose API has not answered. Example data only.

import {
	type BoardKindId,
	type BoardKinds,
	NO_BOARD_KINDS,
} from "@renown/game-data";
import type * as SharedModule from "./shared-answer";
import type { SharedAnswer, SharedRead } from "./shared-answer";

const given = new Map<SharedRead<unknown>, unknown>();

/** The gate's answer with rows for these kinds only. */
export function only(...kinds: BoardKindId[]): BoardKinds {
	const open: Record<string, boolean> = { ...NO_BOARD_KINDS };
	for (const kind of kinds) {
		open[kind] = true;
	}
	return open as BoardKinds;
}

/** Answers `read` with `value` until forgetAnswers(). */
export function answer<T>(read: SharedRead<T>, value: T): void {
	given.set(read as SharedRead<unknown>, value);
}

/** Every read unanswered again. */
export function forgetAnswers(): void {
	given.clear();
}

/** shared-answer.ts with useShared reading the answers given above. */
export function fakeSharedModule(
	real: typeof SharedModule
): typeof SharedModule {
	function useShared<T>(read: SharedRead<T> | null): SharedAnswer<T | null> {
		if (read === null) {
			return { answered: false, value: null };
		}
		return given.has(read as SharedRead<unknown>)
			? { answered: true, value: given.get(read as SharedRead<unknown>) as T }
			: read.unanswered;
	}
	return { ...real, useShared: useShared as typeof real.useShared };
}
