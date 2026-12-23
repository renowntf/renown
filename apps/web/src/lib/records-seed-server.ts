// Server code only. The Records hub's first answers for the page's first HTML
// (components/records-seed.tsx), from the reads the gate already keeps for 30
// seconds (records-gate.ts). The page waits for them at most a moment: a slow
// one is left out, and the browser asks as before.

import type { RecordsAnswers } from "@/components/records-seed";

import { boardKinds, mapsBoard, timerIndex } from "./records-gate";

const WAIT_MS = 600;

function soon<T>(read: Promise<T>): Promise<T | null> {
	return Promise.race([
		read,
		new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS)),
	]);
}

export async function readRecordsSeed(): Promise<RecordsAnswers | null> {
	const [kinds, index, maps] = await Promise.all([
		soon(boardKinds()),
		soon(timerIndex()),
		soon(mapsBoard()),
	]);
	// No kind open is also what a failed read looks like: the browser asks.
	return kinds && Object.values(kinds).some(Boolean)
		? { index, kinds, maps }
		: null;
}
