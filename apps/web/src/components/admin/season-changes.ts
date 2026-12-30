// What changed in the season since its last save, page by page, for the save
// bar's count and the red dots on the strip. One change is one thing a
// person did: a date, a rule, a tile ticked or unticked, an editor's text.
// Something set back to its saved value is no change.

import {
	adminWorkshopMapOn,
	adminWorkshopMissionOn,
	birthdayConfig,
	emptyAdminListProblem,
	MAPS,
	MVM_MISSIONS,
	type RenownAdminConfig,
	WORKSHOP_MAPS,
	WORKSHOP_MISSIONS,
} from "@renown/game-data";

import type { AdminPageId } from "./admin-pages";

export type EditorKey =
	| "contracts"
	| "featuredEvent"
	| "mapContracts"
	| "masteryContracts"
	| "seasonContracts"
	| "seasonPassRewards";

export const EDITORS: readonly {
	key: EditorKey;
	label: string;
	rows: number;
}[] = [
	{ key: "contracts", label: "Mission contracts", rows: 16 },
	{ key: "mapContracts", label: "Map contract assignments", rows: 12 },
	{ key: "seasonContracts", label: "Season contracts", rows: 12 },
	{ key: "masteryContracts", label: "Mastery contracts", rows: 12 },
	{ key: "seasonPassRewards", label: "Season pass rewards", rows: 12 },
	{ key: "featuredEvent", label: "Live bonus event", rows: 8 },
];

/** The editors' text where it differs from the saved configuration. */
export type EditorDrafts = Partial<Record<EditorKey, string>>;

/** The season pages that edit the configuration. */
export type SeasonPageId = Extract<
	AdminPageId,
	"contracts" | "maps" | "missions" | "playlists" | "season"
>;

export type SeasonChanges = Readonly<Record<SeasonPageId, number>>;

export const NO_CHANGES: SeasonChanges = {
	contracts: 0,
	maps: 0,
	missions: 0,
	playlists: 0,
	season: 0,
};

/** An editor's text for a configuration, as the page first shows it. */
export function editorText(config: RenownAdminConfig, key: EditorKey): string {
	return JSON.stringify(config[key], null, 2);
}

function fieldsChanged(a: object, b: object): number {
	const before = a as Record<string, unknown>;
	const after = b as Record<string, unknown>;
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	let count = 0;
	for (const key of keys) {
		if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
			count += 1;
		}
	}
	return count;
}

/** How many of `ids` are in one list and not in the other. */
function ticksChanged(
	ids: readonly string[],
	before: readonly string[],
	after: readonly string[]
): number {
	return ids.filter((id) => before.includes(id) !== after.includes(id)).length;
}

const MAP_IDS = MAPS.map((map) => map.id);
const POPFILES = MVM_MISSIONS.map((mission) => mission.popfile);

function mapsChanged(a: RenownAdminConfig, b: RenownAdminConfig): number {
	return (
		ticksChanged(MAP_IDS, a.enabledMapIds, b.enabledMapIds) +
		WORKSHOP_MAPS.filter(
			({ id }) => adminWorkshopMapOn(a, id) !== adminWorkshopMapOn(b, id)
		).length
	);
}

/** A Workshop map brings and takes its own missions: only a mission whose
 *  map is on before and after counts on its own. */
function missionsChanged(a: RenownAdminConfig, b: RenownAdminConfig): number {
	return (
		ticksChanged(POPFILES, a.enabledMissionIds, b.enabledMissionIds) +
		ticksChanged(
			[...new Set([...a.enabledAotRouteIds, ...b.enabledAotRouteIds])],
			a.enabledAotRouteIds,
			b.enabledAotRouteIds
		) +
		WORKSHOP_MISSIONS.filter(
			(mission) =>
				adminWorkshopMapOn(a, mission.mapId) &&
				adminWorkshopMapOn(b, mission.mapId) &&
				adminWorkshopMissionOn(a, mission) !==
					adminWorkshopMissionOn(b, mission)
		).length
	);
}

export function seasonChanges(
	saved: RenownAdminConfig,
	edited: RenownAdminConfig,
	drafts: EditorDrafts
): SeasonChanges {
	return {
		contracts: EDITORS.filter(({ key }) => {
			const text = drafts[key];
			return text !== undefined && text !== editorText(saved, key);
		}).length,
		maps: mapsChanged(saved, edited),
		missions: missionsChanged(saved, edited),
		playlists: fieldsChanged(saved.operation, edited.operation),
		season:
			fieldsChanged(saved.season, edited.season) +
			fieldsChanged(birthdayConfig(saved), birthdayConfig(edited)),
	};
}

/** The configuration with the version it was read at (routes/admin.ts); a
 *  save only writes over that version. */
export type VersionedConfig = RenownAdminConfig & { version?: string | null };

/** What a save sends. Tunables and the boss layer have their own page, so
 *  they only go along when they changed here. */
export function savedPayload(
	saved: VersionedConfig,
	next: RenownAdminConfig
): VersionedConfig {
	const payload: VersionedConfig = { ...next, version: saved.version };
	for (const key of ["tunables", "bossOverrides"] as const) {
		if (JSON.stringify(saved[key]) === JSON.stringify(next[key])) {
			delete payload[key];
		}
	}
	return payload;
}

/** Fields the API adds to its answer: they say nothing about what was saved. */
const ANSWER_FIELDS: ReadonlySet<string> = new Set([
	"playlistOverrides",
	"saved",
	"seasonMonthlyFrom",
	"version",
]);

/** The same values, in any order of the fields; null is a field left out. */
function sameValues(a: unknown, b: unknown): boolean {
	const left = a ?? null;
	const right = b ?? null;
	if (
		left === null ||
		right === null ||
		typeof left !== "object" ||
		typeof right !== "object"
	) {
		return left === right;
	}
	const one = left as Record<string, unknown>;
	const other = right as Record<string, unknown>;
	return (
		Array.isArray(left) === Array.isArray(right) &&
		[...new Set([...Object.keys(one), ...Object.keys(other)])].every((key) =>
			sameValues(one[key], other[key])
		)
	);
}

/** Whether a save that got no answer is what is saved now: a newer version
 *  that holds everything it sent. */
export function saveLanded(
	sent: VersionedConfig,
	now: VersionedConfig
): boolean {
	const saved = now as unknown as Record<string, unknown>;
	return (
		now.version !== sent.version &&
		Object.entries(sent).every(
			([key, value]) => ANSWER_FIELDS.has(key) || sameValues(value, saved[key])
		)
	);
}

/** The configuration after a save: what the API answered, with every part
 *  that was edited while the save ran left as it is now. */
export function withLaterEdits(
	sent: VersionedConfig,
	now: VersionedConfig,
	answer: VersionedConfig
): VersionedConfig {
	const before = sent as unknown as Record<string, unknown>;
	const later = Object.entries(now).filter(
		([key, value]) => value !== before[key]
	);
	return { ...answer, ...Object.fromEntries(later) };
}

/** The editors' texts written while the save ran. */
export function laterDrafts(
	sent: EditorDrafts,
	now: EditorDrafts
): EditorDrafts {
	return Object.fromEntries(
		Object.entries(now).filter(([key, text]) => text !== sent[key as EditorKey])
	);
}

export function changeCount(changes: SeasonChanges): number {
	return Object.values(changes).reduce((total, count) => total + count, 0);
}

/** "1 change not saved", "3 changes not saved". */
export function changesLine(count: number): string {
	return `${count} ${count === 1 ? "change" : "changes"} not saved`;
}

/**
 * Why an editor's text does not parse: the line it stops on, or null when it
 * reads fine. Each engine words the position its own way, so the line is
 * worked out from the character where the parse gave up, when it names one.
 */
export function jsonProblem(text: string): string | null {
	try {
		JSON.parse(text);
		return null;
	} catch (error) {
		const message = error instanceof Error ? error.message : "";
		const named = /line (\d+)/i.exec(message)?.[1];
		const position = /position (\d+)/i.exec(message)?.[1];
		const line = named
			? Number(named)
			: position
				? text.slice(0, Number(position)).split("\n").length
				: text.trimEnd().split("\n").length;
		return `Line ${line} does not parse.`;
	}
}

/** Why an editor's text cannot be saved: it does not parse, or its list is
 *  empty. Null when it reads fine. */
export function editorProblem(key: EditorKey, text: string): string | null {
	return (
		jsonProblem(text) ?? emptyAdminListProblem({ [key]: JSON.parse(text) })
	);
}

/** The edited configuration with every editor's text read into it, or why it
 *  cannot be saved: the editor that does not read, or a list that is empty. */
export function withDrafts(
	edited: RenownAdminConfig,
	drafts: EditorDrafts
): { config: RenownAdminConfig } | { problem: string } {
	const next: Record<string, unknown> = { ...edited };
	for (const { key, label } of EDITORS) {
		const text = drafts[key];
		if (text === undefined) {
			continue;
		}
		const problem = jsonProblem(text);
		if (problem) {
			return { problem: `${label}: ${problem} Nothing was saved.` };
		}
		next[key] = JSON.parse(text);
	}
	const empty = emptyAdminListProblem(next);
	if (empty) {
		return { problem: `${empty} Nothing was saved.` };
	}
	return { config: next as unknown as RenownAdminConfig };
}

/** How many entries an editor holds, from its text; null when it has none to
 *  count (the one bonus event, or text that does not read). */
export function entryCount(text: string): number | null {
	try {
		const value: unknown = JSON.parse(text);
		if (Array.isArray(value)) {
			return value.length;
		}
		if (value && typeof value === "object" && !("multiplier" in value)) {
			return Object.keys(value).length;
		}
		return null;
	} catch {
		return null;
	}
}
