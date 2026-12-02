// The Collector level: everything in the Collector's Book is worth
// Collector points, rarer things worth more, and the points add up to a
// level. Every level costs a little more than the one before. The milestone
// levels pay a title, and level 50 turns your name Collector's red, the
// colour of TF2's Collector's quality.

/** Points for one collected thing, by what it is. */
export const COLLECTOR_POINTS = {
	/** A robot logged in the Book, by kind. */
	robot: { boss: 30, giant: 10, robot: 4, support: 6, tank: 6 },
	/** A season medal, or a season grade's badge shell. */
	medal: 25,
	grade: 25,
	/** A spell token found, and a weapon imprint bought. */
	spell: 10,
	imprint: 20,
	/** A map stamp, plus a bonus once every mission on the map is cleared. */
	stamp: 15,
	stampComplete: 10,
	/** An upgrade token held, by tier: Freelance up to Elite. */
	token: [2, 4, 8, 16],
} as const;

/** The Collector's quality colour from TF2. */
export const COLLECTORS_RED = "#aa0000";

export const COLLECTOR_MAX_LEVEL = 50;

/** Points to go from a level to the next: 10 at level 1, 2 more each level. */
export function collectorLevelCost(level: number): number {
	return 10 + 2 * (Math.max(1, level) - 1);
}

export interface CollectorMilestone {
	level: number;
	/** What the milestone pays, read as a line: "Title: Pack Rat". */
	reward: string;
	title: string;
}

export const COLLECTOR_MILESTONES: readonly CollectorMilestone[] = [
	{ level: 5, reward: "Title: Pack Rat", title: "Pack Rat" },
	{ level: 10, reward: "Title: Hoarder", title: "Hoarder" },
	{ level: 20, reward: "Title: Curator", title: "Curator" },
	{ level: 30, reward: "Title: Archivist", title: "Archivist" },
	{ level: 40, reward: "Title: Connoisseur", title: "Connoisseur" },
	{
		level: 50,
		reward: "Title: Mann Co. Collector, and your name in Collector's red",
		title: "Mann Co. Collector",
	},
];

export interface CollectorLevelState {
	level: number;
	/** The next milestone, or null past the last one. */
	milestone: CollectorMilestone | null;
	/** Points needed for the next level; 0 at the top. */
	need: number;
	/** Points into the current level. */
	into: number;
	points: number;
	/** The best title reached so far, or null. */
	title: string | null;
}

export function collectorLevel(points: number): CollectorLevelState {
	const total = Math.max(0, Math.floor(points));
	let level = 1;
	let left = total;
	while (level < COLLECTOR_MAX_LEVEL && left >= collectorLevelCost(level)) {
		left -= collectorLevelCost(level);
		level += 1;
	}
	const top = level >= COLLECTOR_MAX_LEVEL;
	const reached = COLLECTOR_MILESTONES.filter((entry) => entry.level <= level);
	return {
		into: top ? 0 : left,
		level,
		milestone:
			COLLECTOR_MILESTONES.find((entry) => entry.level > level) ?? null,
		need: top ? 0 : collectorLevelCost(level),
		points: total,
		title: reached.at(-1)?.title ?? null,
	};
}
