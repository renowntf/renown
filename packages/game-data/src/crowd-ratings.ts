// Mission and map ratings: what mercs think of a mission or a map, as Bad,
// Good or Very good. The game asks after every run ("How was the mission?",
// after "How was the match?", which is kept apart) and keeps one answer per
// merc and run. On the site a merc who has played a
// mission or a map can rate it too: one vote per merc and mission, and one
// per merc and map (a map's own vote is about the map itself, its layout and
// looks). The rules here are shared by the API and the site.

export const CROWD_RATING_VALUES = ["bad", "good", "very_good"] as const;
export type CrowdRatingValue = (typeof CROWD_RATING_VALUES)[number];

export const CROWD_RATING_LABELS: Readonly<Record<CrowdRatingValue, string>> = {
	bad: "Bad",
	good: "Good",
	very_good: "Very good",
};

export type CrowdRatingKind = "maps" | "missions";

export function isCrowdRatingValue(value: unknown): value is CrowdRatingValue {
	return (
		typeof value === "string" &&
		(CROWD_RATING_VALUES as readonly string[]).includes(value)
	);
}

/**
 * How the game writes a mission or map name in a rating: lower case, and
 * anything but letters, digits, _ and - replaced (see the plugin's
 * ratings.inc). Maps take no dashes.
 */
export function crowdRatingKey(
	name: string,
	kind: CrowdRatingKind = "missions"
): string {
	const lower = name.toLowerCase();
	return kind === "maps"
		? lower.replace(/[^a-z0-9_]/g, "_")
		: lower.replace(/[^a-z0-9_-]/g, "-");
}

/** One in-game mission answer: one merc's, for one run. */
export interface RunRatingAnswer {
	map: string;
	/** Empty when the game knew no mission: the map stands in. */
	mission: string;
	ratedAt: number;
	rating: CrowdRatingValue;
	runId?: string;
	steamId: string;
}

/** A merc's own vote on the site for a mission. */
export interface SiteMissionVote {
	/** The map the mission is played on, when known. */
	map: string;
	mission: string;
	ratedAt: number;
	rating: CrowdRatingValue;
	steamId: string;
}

/** A rating that counts in a mission's sum. */
export interface CountedRating {
	map: string;
	mission: string;
	rating: CrowdRatingValue;
}

function missionOf(answer: Pick<RunRatingAnswer, "map" | "mission">): string {
	return answer.mission || answer.map;
}

function mercMission(steamId: string, mission: string): string {
	return `${steamId}\n${mission}`;
}

/**
 * The ratings that count for the mission sums. Every in-game answer counts,
 * and so does every site vote (the latest per merc and mission), but never
 * twice for the same run: a merc's site vote takes the place of their own
 * most recent in-game answer for that mission instead of adding to it.
 */
export function countedMissionRatings(
	answers: readonly RunRatingAnswer[],
	votes: readonly SiteMissionVote[]
): CountedRating[] {
	const latestVote = new Map<string, SiteMissionVote>();
	for (const vote of votes) {
		const key = mercMission(vote.steamId, vote.mission);
		const held = latestVote.get(key);
		if (!held || vote.ratedAt >= held.ratedAt) {
			latestVote.set(key, vote);
		}
	}
	// The most recent in-game answer of each merc who also voted.
	const replaced = new Map<string, RunRatingAnswer>();
	for (const answer of answers) {
		const key = mercMission(answer.steamId, missionOf(answer));
		if (!latestVote.has(key)) {
			continue;
		}
		const held = replaced.get(key);
		if (!held || answer.ratedAt > held.ratedAt) {
			replaced.set(key, answer);
		}
	}
	const dropped = new Set(replaced.values());
	const counted: CountedRating[] = answers
		.filter((answer) => !dropped.has(answer))
		.map((answer) => ({
			map: answer.map,
			mission: missionOf(answer),
			rating: answer.rating,
		}));
	for (const [key, vote] of latestVote) {
		counted.push({
			map: vote.map || replaced.get(key)?.map || "",
			mission: vote.mission,
			rating: vote.rating,
		});
	}
	return counted;
}

/** The latest vote per merc and target: one map vote per merc, latest wins. */
export function latestVotes<
	Vote extends { ratedAt: number; steamId: string; target: string },
>(votes: readonly Vote[]): Vote[] {
	const latest = new Map<string, Vote>();
	for (const vote of votes) {
		const key = mercMission(vote.steamId, vote.target);
		const held = latest.get(key);
		if (!held || vote.ratedAt >= held.ratedAt) {
			latest.set(key, vote);
		}
	}
	return [...latest.values()];
}

/** A merc's own rating of a mission, and where it came from. */
export interface MyCrowdRating {
	from: "game" | "site" | null;
	rating: CrowdRatingValue | null;
}

/**
 * The rating a merc sees as theirs for a mission. Their site vote when they
 * have one, as that is what counts, else their latest in-game answer. For the
 * end screen of one run (`runId`), their in-game answer for that run when it
 * is newer than the vote.
 */
export function myMissionRating(
	answers: readonly Pick<RunRatingAnswer, "ratedAt" | "rating" | "runId">[],
	vote: Pick<SiteMissionVote, "ratedAt" | "rating"> | null,
	runId: string | null = null
): MyCrowdRating {
	if (runId) {
		const run = answers.find((answer) => answer.runId === runId);
		if (run && !(vote && vote.ratedAt >= run.ratedAt)) {
			return { from: "game", rating: run.rating };
		}
	}
	if (vote) {
		return { from: "site", rating: vote.rating };
	}
	let latest: (typeof answers)[number] | null = null;
	for (const answer of answers) {
		if (!latest || answer.ratedAt > latest.ratedAt) {
			latest = answer;
		}
	}
	return latest
		? { from: "game", rating: latest.rating }
		: { from: null, rating: null };
}

/** A run a merc played, as the API keeps it. */
export interface PlayedRun {
	map: string;
	missionId: string;
}

/**
 * The run that shows a merc has played a mission (its rating key) or a map
 * (any mission on it), or null when they never have. Only a merc who played
 * it may rate it.
 */
export function findPlayedRun(
	runs: readonly PlayedRun[],
	kind: CrowdRatingKind,
	key: string
): PlayedRun | null {
	return (
		runs.find((run) =>
			kind === "maps"
				? crowdRatingKey(run.map, "maps") === key
				: crowdRatingKey(run.missionId || run.map) === key
		) ?? null
	);
}
