// Server code only. The play gate and the live servers for a lobby page's
// first HTML (components/play-seed.tsx), beside the community goals
// (goals-seed-server.ts) and with the same short wait: a slow or failed
// answer is null, and the browser asks as before.

import {
	ACTIVITY_PATH,
	ENLISTMENT_PATH,
	type PlaySeed,
	parseGateAnswer,
	parseSeedServers,
} from "@/components/parse-play-seed";

import { readApi } from "./server-api";

const SEED_OPTIONS = { revalidateSeconds: 30, timeoutMs: 600 };

/** The play gate alone, for a page that shows no live servers. */
export async function readGateSeed(): Promise<PlaySeed> {
	return {
		gate: await readApi(ENLISTMENT_PATH, parseGateAnswer, SEED_OPTIONS),
		servers: null,
	};
}

export async function readPlaySeed(): Promise<PlaySeed> {
	const [gate, servers] = await Promise.all([
		readApi(ENLISTMENT_PATH, parseGateAnswer, SEED_OPTIONS),
		readApi(ACTIVITY_PATH, parseSeedServers, SEED_OPTIONS),
	]);
	return { gate, servers };
}
