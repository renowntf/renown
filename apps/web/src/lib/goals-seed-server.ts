// Server code only. The community goals for a lobby page's first HTML
// (components/community/goals-seed.tsx). The page waits for them at most a
// moment: a slow or failed answer is null, and the browser asks as before.

import {
	GOALS_PATH,
	parseCommunityGoals,
} from "@/components/community/parse-goals";

import { readApi } from "./server-api";

/** Long enough that a page seldom waits on the API, short enough that the
 *  first draw is close to what the browser's own ask brings a moment later. */
const SEED_OPTIONS = { revalidateSeconds: 30, timeoutMs: 600 };

export function readGoalsSeed() {
	return readApi(GOALS_PATH, parseCommunityGoals, SEED_OPTIONS);
}
