// Server code only. The Records hub's first answers for the page's first HTML
// (components/records-seed.tsx), from the reads the gate already keeps
// (records-gate.ts hubReads): the last answer at once, a newer one behind it.
// Only the first visit after a start waits, at most a moment: a slow answer is
// left out, and the browser asks as before.

import type { RecordsAnswers } from "@/components/records-seed";

import { hubReads } from "./records-gate";

const WAIT_MS = 600;

function soon<T>(read: Promise<T | undefined>): Promise<T | null> {
	return Promise.race([
		read.then((answer) => answer ?? null),
		new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS)),
	]);
}

export async function readRecordsSeed(): Promise<RecordsAnswers | null> {
	const reads = hubReads();
	const [kinds, index, maps] = await Promise.all([
		soon(reads.kinds),
		soon(reads.index),
		soon(reads.maps),
	]);
	// No kind open is also what a failed read looks like: the browser asks.
	return kinds && Object.values(kinds).some(Boolean)
		? { index, kinds, maps }
		: null;
}
