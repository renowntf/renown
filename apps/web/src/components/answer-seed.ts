"use client";

// Shared answers (shared-answer.ts) the server read for this page, so its
// first HTML already shows the boards they open. The server and the first
// paint in the browser both read them here; after that each shared read
// speaks for itself.

import { createContext, useContext } from "react";

import type { SharedAnswer, SharedRead } from "./shared-answer";

/** The server's answers by the shared read they belong to; null on a page
 *  that has none. */
export const AnswerSeed = createContext<ReadonlyMap<
	object,
	SharedAnswer<unknown>
> | null>(null);

/** The server's answer to `read`, if this page came with one. */
export function useSeeded<T>(read: SharedRead<T>): SharedAnswer<T> | undefined {
	return useContext(AnswerSeed)?.get(read) as SharedAnswer<T> | undefined;
}
