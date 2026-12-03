// Run history: every wave attempt and every mission clear, with the squad.
//
// The game server (renown/run_history*.inc) writes one wave record per wave
// attempt: a lost wave that is retried is a new attempt. Each record holds
// every merc who was on RED at any time in that attempt, with their classes,
// the Renown tokens they held for what they played, their Upgrade Station
// upgrades and the wave's own numbers. It sends them in batches to
// POST /api/renown/server-waves. The API keeps them (run-history-store.ts)
// and builds a mission clear from the final wave of a won mission
// (run-history-clear.ts). The site shows a run wave by wave, a mission's
// clears and a merc's run history. Keep this file the same in both worktrees.

import type { TokenTier } from "./tokens";
import type { TfClassId } from "./live-match";

export const WAVE_RESULTS = ["won", "lost", "abandoned"] as const;
/** won: cleared. lost: the robots won. abandoned: the run ended mid-wave. */
export type WaveResult = (typeof WAVE_RESULTS)[number];

export const RUN_HISTORY_MERC_KINDS = ["player", "bot", "standIn"] as const;
/** A bot (Defender Bots) or a stand-in (the self-test's fake merc) is shown
 * marked, and never counts as a player: no first clear, no run history. */
export type RunHistoryMercKind = (typeof RUN_HISTORY_MERC_KINDS)[number];

/** The loadout positions an Upgrade Station upgrade can sit on. */
export const RUN_UPGRADE_SLOTS = [
	"primary",
	"secondary",
	"melee",
	"pda",
	"pda2",
	"building",
] as const;
export type RunUpgradeSlot = (typeof RUN_UPGRADE_SLOTS)[number];

/** One upgrade: TF2's attribute name (scripts/items/mvm_upgrades.txt), how
 * many levels are bought, and the credits they cost. */
export interface UpgradeLevel {
	credits: number;
	id: string;
	level: number;
}

/** What a merc had bought at the Upgrade Station for the class they played. */
export interface UpgradeSnapshot {
	/** Credits spent on these upgrades, the sum of their `credits`. */
	credits: number;
	/** Upgrades on the merc (resistances, speed, regen). */
	player: UpgradeLevel[];
	/** Upgrades on the items equipped in each slot. */
	weapons: Partial<Record<RunUpgradeSlot, UpgradeLevel[]>>;
}

/** A class token covers the class's player upgrades; a weapon token covers
 * the item upgrades of its slot. */
export const TOKEN_SCOPES = ["class", "primary", "secondary", "melee"] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

export const TOKEN_SCOPE_COVERS: Readonly<
	Record<TokenScope, "player" | "primary" | "secondary" | "melee">
> = {
	class: "player",
	melee: "melee",
	primary: "primary",
	secondary: "secondary",
};

/** The tiers, lowest first, as the plugin and the sync name them. */
export const RUN_TOKEN_TIERS = [
	"freelance",
	"mercenary",
	"commando",
	"elite",
] as const satisfies readonly TokenTier[];

/** The tokens a merc held for one scope: how many of each tier, and the best
 * tier held, which is the one in effect (null with none). */
export interface TokenHold {
	best: TokenTier | null;
	counts: Record<TokenTier, number>;
	/** The upgrades this scope's tokens are for (TOKEN_SCOPE_COVERS). */
	covers: "player" | "primary" | "secondary" | "melee";
}

/** The tokens in effect for the class played: its class token and the three
 * weapon tokens. Bots and stand-ins hold none. */
export interface TokenState {
	classId: TfClassId;
	scopes: Record<TokenScope, TokenHold>;
}

export interface WaveClassTime {
	classId: TfClassId;
	seconds: number;
}

/** A merc's own numbers in one wave attempt. The three charged kills are
 * optional: a plugin without those counters sends none. */
export interface WaveMercStats {
	australiumKills?: number;
	credits: number;
	cursedKills?: number;
	damage: number;
	deaths: number;
	giants: number;
	healing: number;
	overclockedKills?: number;
	robots: number;
	tanks: number;
}

export const WAVE_STAT_KEYS = [
	"damage",
	"robots",
	"giants",
	"tanks",
	"deaths",
	"healing",
	"credits",
] as const satisfies readonly (keyof WaveMercStats)[];

export const WAVE_CHARGED_KILL_KEYS = [
	"overclockedKills",
	"australiumKills",
	"cursedKills",
] as const satisfies readonly (keyof WaveMercStats)[];

/** One merc in one wave attempt. */
export interface WaveMerc {
	/** Classes played this wave, most seconds first. */
	classes: WaveClassTime[];
	/** The class at the wave's end, or when they left. */
	endClass: TfClassId | null;
	/** The Steam ID, or "bot-<n>" for a bot or a stand-in. */
	id: string;
	/** True when they came onto RED after the wave started. */
	joinedLate: boolean;
	kind: RunHistoryMercKind;
	/** True when they left RED before the wave ended. */
	left: boolean;
	/** Their name at the time. */
	name: string;
	secondsOnTeam: number;
	stats: WaveMercStats;
	/** Null for a bot or a stand-in. */
	steamId: string | null;
	tokens: TokenState | null;
	upgrades: UpgradeSnapshot;
}

/** A wave attempt as the game server reports it. */
export interface WaveRecordReport {
	attempt: number;
	durationSeconds: number;
	endedAt: string;
	/** True on the wave that won the mission. */
	finalWave: boolean;
	/** The fewest mercs on RED at once during the wave. */
	lowestTeamSize: number;
	map: string;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	popfile: string;
	result: WaveResult;
	runId: string;
	seasonNumber: number;
	shortHanded: boolean;
	squad: WaveMerc[];
	startedAt: string;
	/** The most mercs on RED at once during the wave. */
	teamSize: number;
	/** The mission's waves, 0 when endless. */
	totalWaves: number;
	wave: number;
}

/** A stored wave record: the report, its id and its server. */
export interface WaveRecord extends WaveRecordReport {
	/** "<server>:<run>:<wave>:<attempt>". */
	id: string;
	serverId: string;
}

/** The batch a game server sends. */
export interface WaveBatchReport {
	records: WaveRecordReport[];
	serverId: string;
	syncedAt: string;
}

export interface WaveBatchAnswer {
	/** Records stored now. */
	accepted: number;
	/** Records that were already stored: sent twice, counted once. */
	duplicates: number;
	/** Mission clears built or brought up to date by this batch. */
	clears: string[];
}

/** One merc of a mission clear. */
export interface ClearMerc {
	/** Every class they played in the run. */
	classes: TfClassId[];
	/** The class at the win, or when they left. */
	endClass: TfClassId | null;
	/** Their first clear of this mission on Renown. Never for a bot. */
	firstClear: boolean;
	id: string;
	kind: RunHistoryMercKind;
	name: string;
	steamId: string | null;
	tokens: TokenState | null;
	upgrades: UpgradeSnapshot;
	/** The waves of the run they were on RED for. */
	waves: number[];
}

/** One won mission. */
export interface MissionClear {
	/** Lost attempts before the win. */
	attemptsLost: number;
	/** Played some wave of the run but were not on RED at the win. */
	alsoPlayed: ClearMerc[];
	clearedAt: string;
	durationSeconds: number;
	/** "<server>:<run>". */
	id: string;
	map: string;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	runId: string;
	seasonNumber: number;
	serverFirst: boolean;
	serverId: string;
	/** On RED at the final wave's win. */
	squad: ClearMerc[];
	/** The ids of the run's wave records, in play order. */
	waveIds: string[];
}

/** A merc's part in a run, from the run sessions their syncs wrote. */
export interface RunSessionLink {
	completed: boolean;
	displayName: string;
	stars: number;
	steamId: string;
	wavesCompleted: number[];
}

export type RunOutcome = "cleared" | "lost" | "in progress";

/** GET /api/renown/runs/:serverId/:runId */
export interface RunHistory {
	clear: MissionClear | null;
	endedAt: string;
	map: string;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	outcome: RunOutcome;
	runId: string;
	seasonNumber: number;
	serverId: string;
	sessions: RunSessionLink[];
	startedAt: string;
	waves: WaveRecord[];
}

/** GET /api/renown/missions/:missionId/clears */
export interface MissionClearsPage {
	clears: MissionClear[];
	missionId: string;
	/** Pass as `before` for the next page; null on the last page. */
	next: string | null;
	view: "latest" | "firsts";
}

/** One run in a merc's history. */
export interface PlayerRunRow {
	classes: TfClassId[];
	endedAt: string;
	firstClear: boolean;
	map: string;
	missionId: string;
	mode: "rift" | "expedition" | "aot";
	outcome: RunOutcome;
	runId: string;
	serverId: string;
	startedAt: string;
	/** Wave attempts the merc played, and how many of them were won. */
	waves: number;
	wavesWon: number;
}

/** GET /api/renown/players/:steamId/runs */
export interface PlayerRunsPage {
	next: string | null;
	runs: PlayerRunRow[];
	steamId: string;
}

/** Most records in one batch, mercs in one record, and rows in one page. */
export const WAVE_BATCH_MAX_RECORDS = 16;
export const WAVE_SQUAD_MAX = 40;
export const RUN_HISTORY_PAGE_SIZE = 20;

export function waveRecordId(
	serverId: string,
	runId: string,
	wave: number,
	attempt: number
): string {
	return `${serverId}:${runId}:${wave}:${attempt}`;
}

export function runRecordId(serverId: string, runId: string): string {
	return `${serverId}:${runId}`;
}

/** A paging cursor that sorts like the time, ties broken by the id. */
export function pageKey(at: string, id: string): string {
	return `${at}|${id}`;
}
