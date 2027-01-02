// Power Up Canteens by kind: how many of each a merc used and, as a Medic,
// shared, in a run and in each of its waves. The game server counts them from
// TF2's own events (canteens.inc in the plugin) and sends them with the run;
// the run's stats canteensUsed and canteensShared stay the totals, and
// achievements read only those.
//
// A run from before this has the totals and no kinds. Nothing guesses them:
// what the kinds do not explain is shown as canteens of an unknown kind.
//
// This file stands on its own, like run-afk.ts.

/** The kinds, as the game server, the API and Titan name them. */
export const CANTEEN_KINDS = [
	"uber",
	"crits",
	"ammo",
	"recall",
	"building",
] as const;

export type CanteenKind = (typeof CANTEEN_KINDS)[number];

/** What TF2's Upgrade Station calls each, in short. */
export const CANTEEN_LABELS: Readonly<Record<CanteenKind, string>> = {
	ammo: "Ammo Refill",
	building: "Building Upgrade",
	crits: "Crits",
	recall: "Return to Base",
	uber: "ÜberCharge",
};

/** Most waves a report lists, as `wavesCompleted`. */
export const CANTEEN_MAX_WAVES = 128;

/** How many of each kind; a kind without any is left out. */
export type CanteenCounts = Partial<Record<CanteenKind, number>>;

export interface CanteenUse {
	shared: CanteenCounts;
	used: CanteenCounts;
}

export interface CanteenWave extends CanteenUse {
	wave: number;
}

/** One merc's canteens in one run. */
export interface RunCanteens extends CanteenUse {
	/** Those of the bots on the team, never in the merc's own numbers. */
	bots: CanteenUse;
	/** Only the waves with a canteen; a long run has its last ones. */
	waves: readonly CanteenWave[];
}

/** One merc's canteens as a report shows them: always the totals, and the
 *  kinds when the run counted them. */
export interface CanteenTally {
	kinds?: CanteenUse & { waves: readonly CanteenWave[] };
	shared: number;
	used: number;
}

type Loose = Record<string, unknown>;

function isRecord(value: unknown): value is Loose {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, Math.trunc(value))
		: 0;
}

function countsOf(value: unknown): CanteenCounts {
	const counts: CanteenCounts = {};
	if (isRecord(value)) {
		for (const kind of CANTEEN_KINDS) {
			const count = whole(value[kind]);
			if (count > 0) {
				counts[kind] = count;
			}
		}
	}
	return counts;
}

/** Counts by kind as stored or sent; a kind nobody knows is dropped. */
export function canteenUseOf(value: unknown): CanteenUse {
	const use = isRecord(value) ? value : {};
	return { shared: countsOf(use.shared), used: countsOf(use.used) };
}

/** How many there are of every kind together. */
export function canteenCount(counts: CanteenCounts): number {
	return CANTEEN_KINDS.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);
}

function isUsed(use: CanteenUse): boolean {
	return canteenCount(use.used) + canteenCount(use.shared) > 0;
}

function wavesOf(value: unknown): CanteenWave[] {
	const listed = Array.isArray(value) ? value : [];
	return listed.slice(-CANTEEN_MAX_WAVES).flatMap((entry) => {
		const use = canteenUseOf(entry);
		const wave = isRecord(entry) ? whole(entry.wave) : 0;
		return wave > 0 && isUsed(use) ? [{ ...use, wave }] : [];
	});
}

/** A run's canteens as stored or sent. Null for a run from before the kinds
 *  were counted, which is not the same as a run with none. */
export function runCanteensOf(value: unknown): RunCanteens | null {
	return isRecord(value)
		? {
				...canteenUseOf(value),
				bots: canteenUseOf(value.bots),
				waves: wavesOf(value.waves),
			}
		: null;
}

/** One merc's tally from their run's scoreboard and its canteens; undefined
 *  when they used none. The total is never below what the kinds add up to. */
export function canteenTally(
	scoreboard: unknown,
	canteens: unknown
): CanteenTally | undefined {
	const board = isRecord(scoreboard) ? scoreboard : {};
	const run = runCanteensOf(canteens);
	const used = Math.max(
		whole(board.canteensUsed),
		run ? canteenCount(run.used) : 0
	);
	const shared = Math.max(
		whole(board.canteensShared),
		run ? canteenCount(run.shared) : 0
	);
	if (used + shared === 0) {
		return undefined;
	}
	return {
		...(run
			? { kinds: { shared: run.shared, used: run.used, waves: run.waves } }
			: {}),
		shared,
		used,
	};
}

/** A tally as the API sent it. */
export function parseCanteenTally(value: unknown): CanteenTally | undefined {
	return isRecord(value)
		? canteenTally(
				{ canteensShared: value.shared, canteensUsed: value.used },
				value.kinds
			)
		: undefined;
}

function add(one: CanteenCounts, other: CanteenCounts): CanteenCounts {
	return countsOf(
		Object.fromEntries(
			CANTEEN_KINDS.map((kind) => [kind, (one[kind] ?? 0) + (other[kind] ?? 0)])
		)
	);
}

/** Several counts by kind added up. */
export function addCanteens(uses: readonly CanteenUse[]): CanteenUse {
	return uses.reduce<CanteenUse>(
		(sum, use) => ({
			shared: add(sum.shared, use.shared),
			used: add(sum.used, use.used),
		}),
		{ shared: {}, used: {} }
	);
}

/** The whole team's tally, over the mercs who used any. Its kinds are those
 *  known; the mercs of an older server are in its totals alone. */
export function teamCanteens(
	tallies: readonly (CanteenTally | undefined)[]
): CanteenTally | undefined {
	const known = tallies.filter((tally) => tally !== undefined);
	if (known.length === 0) {
		return undefined;
	}
	const kinds = known.flatMap((tally) => (tally.kinds ? [tally.kinds] : []));
	return {
		...(kinds.length > 0
			? { kinds: { ...addCanteens(kinds), waves: [] } }
			: {}),
		shared: known.reduce((sum, tally) => sum + tally.shared, 0),
		used: known.reduce((sum, tally) => sum + tally.used, 0),
	};
}

/** The bots' canteens of a run from every merc's report of them. Each merc
 *  reports the bots from when they joined, so the highest count is the run's.
 *  Undefined when the bots used none. */
export function botCanteens(
	reports: readonly unknown[]
): CanteenUse | undefined {
	const most = (part: keyof CanteenUse, kind: CanteenKind) =>
		Math.max(
			0,
			...reports.map((report) => runCanteensOf(report)?.bots[part][kind] ?? 0)
		);
	const counts = (part: keyof CanteenUse) =>
		countsOf(
			Object.fromEntries(CANTEEN_KINDS.map((kind) => [kind, most(part, kind)]))
		);
	const use = { shared: counts("shared"), used: counts("used") };
	return isUsed(use) ? use : undefined;
}

/** Counts by kind as the API sent them (the bots' of a run, a merc's over
 *  every run); undefined for none. */
export function parseCanteenUse(value: unknown): CanteenUse | undefined {
	const use = canteenUseOf(value);
	return isUsed(use) ? use : undefined;
}

/** The kinds with a count, most first; as many stay in the kinds' order. */
export function canteensByCount(
	counts: CanteenCounts
): { count: number; kind: CanteenKind }[] {
	return CANTEEN_KINDS.flatMap((kind) => {
		const count = counts[kind] ?? 0;
		return count > 0 ? [{ count, kind }] : [];
	}).toSorted((one, other) => other.count - one.count);
}

/** The kind used most, or null with none. */
export function mostUsedCanteen(counts: CanteenCounts): CanteenKind | null {
	return canteensByCount(counts)[0]?.kind ?? null;
}
