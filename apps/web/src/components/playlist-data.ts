"use client";

// Playlist data for the Play screen: the hydration-safe clock, the playlist
// windows from the API (or the shared schedule when the API is older than
// playlists), and the helpers that turn them into text. No markup lives here.

import type {
	ActivityServer,
	BarPayingContract,
	ContractDefinition,
	ModifierDefinition,
	ModifierId,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	contractBars,
	cosmeticItem,
	formatBars,
	FULL_ROSTER_LABEL,
	getPlaylistStates,
	isFullRosterEntry,
	isModifierId,
	isPlaylistId,
	MASTERY_CONTRACTS,
	MODIFIERS,
	openServerSlots,
	SEASON_CONTRACTS,
	teamSize,
} from "@renown/game-data";
import {
	createContext,
	useContext,
	useMemo,
	useSyncExternalStore,
} from "react";

import { zoneWords } from "@/lib/time-zone/format";
import { entryObjective, objectiveFact } from "./objective-rules";
import { playlistRoller } from "./playlist-rollover";
import { siteTime } from "./site-clock";

// The photo helpers live in map-photos.ts so server pages can use them
// without this client module; the screens that import them from here still do.
// biome-ignore lint/performance/noBarrelFile: keeps the existing imports working.
export {
	MAP_HERO_IMAGE_URLS,
	mapHeroImage,
	mapThumbnail,
} from "./map-photos";

export type ActivityStatus = "loading" | "ready" | "error" | "offline";

export const COUNTDOWN_PREFIX: Readonly<Record<PlaylistId, string>> = {
	blitz: "New map in",
	civilian: "New maps in",
	elite: "New rules in",
	escort: "New maps in",
	expeditions: "New maps in",
	fort: "New maps in",
	gauntlet: "New maps in",
	invasion: "New missions in",
	missions: "New missions in",
	raid: "New maps in",
};

export const DIFFICULTY_LABELS: Readonly<Record<string, string>> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
	nightmare: "Nightmare",
	normal: "Normal",
};

/* ------------------------------------------------------------------------ */
/* Hydration-safe clock                                                      */
/* ------------------------------------------------------------------------ */

function subscribeNothing(): () => void {
	return () => undefined;
}

/** False on the server and during hydration, true afterwards. */
export function useHydrated(): boolean {
	return useSyncExternalStore(
		subscribeNothing,
		() => true,
		() => false
	);
}

let clockNow = 0;
let clockTimer: number | undefined;
const clockListeners = new Set<() => void>();

function subscribeClock(listener: () => void): () => void {
	clockListeners.add(listener);
	if (clockTimer === undefined) {
		clockNow = Date.now();
		clockTimer = window.setInterval(() => {
			clockNow = Date.now();
			for (const notify of clockListeners) {
				notify();
			}
		}, 1000);
	}
	return () => {
		clockListeners.delete(listener);
		if (clockListeners.size === 0 && clockTimer !== undefined) {
			window.clearInterval(clockTimer);
			clockTimer = undefined;
		}
	};
}

function readClock(): number {
	if (clockNow === 0) {
		clockNow = Date.now();
	}
	return clockNow;
}

/**
 * The time a page drawn on the server was drawn at (renown-portal.tsx), so
 * the server and the browser's first pass show the same clock; null on a
 * page the browser draws.
 */
export const ServerNow = createContext<number | null>(null);

/**
 * What `read` makes of the current time. It looks every second, but draws
 * again only when the answer is another one, so ask for the words that show
 * and not for the time itself. On the server and while hydrating the time is
 * the page's ServerNow, and the answer null without one.
 * @param serverNow in place of ServerNow, for what stands above it
 */
export function useClockValue<T extends boolean | number | string | null>(
	read: (now: number) => T,
	serverNow?: number | null
): T | null {
	const pageNow = useContext(ServerNow);
	const drawnAt = serverNow === undefined ? pageNow : serverNow;
	return useSyncExternalStore<T | null>(
		subscribeClock,
		() => read(readClock()),
		() => (drawnAt === null ? null : read(drawnAt))
	);
}

/** The current time, ticking every second: whatever calls this is drawn
 * again on every tick. On the server and while hydrating it is the page's
 * ServerNow, null without one. */
export function useClock(): number | null {
	const serverNow = useContext(ServerNow);
	return useSyncExternalStore<number | null>(
		subscribeClock,
		readClock,
		() => serverNow
	);
}

/* ------------------------------------------------------------------------ */
/* Data helpers                                                              */
/* ------------------------------------------------------------------------ */

function isUsablePlaylistState(value: unknown): value is PlaylistState {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const state = value as Partial<PlaylistState>;
	return (
		isPlaylistId(state.playlist?.id) &&
		Array.isArray(state.current?.entries) &&
		typeof state.current?.endsAt === "string" &&
		Array.isArray(state.next?.entries) &&
		typeof state.next?.endsAt === "string"
	);
}

/**
 * The playlists from the API snapshot, or the shared schedule computed
 * locally when the API is older than playlists. Windows that have ended roll
 * over to the next one without waiting for a refetch. The list stays the
 * same one until then (playlist-rollover.ts).
 * @param serverNow when the server drew the page; null without one
 */
export function usePlaylists(
	snapshot: PortalSnapshot,
	serverNow: number | null = null
): readonly PlaylistState[] {
	const fromApi = snapshot.playlists as readonly unknown[] | undefined;
	const base = useMemo<readonly PlaylistState[]>(() => {
		const usable = Array.isArray(fromApi)
			? fromApi.filter(isUsablePlaylistState)
			: [];
		return usable.length > 0 ? usable : getPlaylistStates(new Date());
	}, [fromApi]);
	const roll = useMemo(() => playlistRoller(base), [base]);
	return useSyncExternalStore(
		subscribeClock,
		() => roll(siteTime(readClock())),
		() => (serverNow === null ? base : roll(siteTime(serverNow)))
	);
}

/**
 * Which playlist a live server counts toward: what the pool runs it as now.
 * Null for Attack on Teufort, which is on no playlist, so its Play button
 * never sends anyone there. Servers older than playlists run the default
 * one for their mode.
 */
export function serverPlaylistId(server: ActivityServer): PlaylistId | null {
	const type = server.serverType ?? server.playlistId;
	if (isPlaylistId(type)) {
		return type;
	}
	// AOT, or a server off the pool on a map that is not MvM (every MvM map
	// is mvm_*): the AOT server of an older API reads as Missions otherwise,
	// and Play would send a Missions player to 2fort.
	const map = server.mapId;
	if (
		type === "aot" ||
		server.mode === "aot" ||
		(map && map !== "unknown" && !map.startsWith("mvm_"))
	) {
		return null;
	}
	return server.mode === "expedition" ? "expeditions" : "missions";
}

export function playlistServers(
	activity: readonly ActivityServer[],
	id: PlaylistId
): readonly ActivityServer[] {
	return activity.filter((server) => serverPlaylistId(server) === id);
}

export function mercsOnPlaylist(
	activity: readonly ActivityServer[],
	id: PlaylistId
): number {
	return playlistServers(activity, id).reduce(
		(total, server) => total + Math.max(0, server.players),
		0
	);
}

/** The best server to join: open slot, a connect address, busiest first. */
export function joinableServer(
	activity: readonly ActivityServer[],
	id: PlaylistId
): ActivityServer | null {
	const open = playlistServers(activity, id).filter(
		(server) => Boolean(server.connectAddress) && openServerSlots(server) > 0
	);
	open.sort((a, b) => {
		if ((a.status === "live") !== (b.status === "live")) {
			return a.status === "live" ? -1 : 1;
		}
		return b.players - a.players;
	});
	return open[0] ?? null;
}

export function windowModifiers(
	modifiers: readonly unknown[]
): readonly ModifierDefinition[] {
	return modifiers
		.filter(isModifierId)
		.map((id: ModifierId) => MODIFIERS.find((modifier) => modifier.id === id))
		.filter((modifier): modifier is ModifierDefinition => Boolean(modifier));
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

/** "3d 13h" for long waits, "1:12:05" inside a day. */
export function formatCountdown(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const days = Math.floor(total / 86_400);
	const hours = Math.floor((total % 86_400) / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;
	if (days > 0) {
		return `${days}d ${hours}h`;
	}
	return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

const START: Intl.DateTimeFormatOptions = {
	hour: "2-digit",
	minute: "2-digit",
	weekday: "short",
};

/** "Tue 17:00", as the reader writes it. */
export function formatLocalStart(iso: string, zone: string): string {
	return zoneWords(iso, START, zone);
}

export function formatMultiplier(value: number): string {
	return `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0$/, "")}x`;
}

/** The team size of a playlist's window: 6, or up to 10 with Big Squad. */
export function partySize(
	playlist: PlaylistDefinition,
	modifiers: readonly string[]
): string {
	const most = teamSize({
		dropIn: playlist.dropIn,
		maxPlayers: playlist.maxPlayers,
		modifiers,
	});
	return playlist.minPlayers > 1
		? `${playlist.minPlayers} to ${most} mercs`
		: `Up to ${most} mercs`;
}

/** Hide file names and internal words from text a player reads. */
export function playerFacing(value: string): string {
	return value
		.replace(/\bmvm_[a-z0-9_]+\b/gi, "this map")
		.replace(/\bpopulation file\b/gi, "route")
		.replace(/\bweapon lane\b/gi, "weapon slot");
}

// What a stat contract asks for, as a verb and the thing it counts, in the
// words of what the game server counts: a Tank counts for every merc who hit
// it, boss damage is damage to Tanks and Halloween bosses (season-contracts.ts).
const STAT_GOALS: Readonly<Record<string, readonly [string, string]>> = {
	assists: ["Get", "kill assists"],
	backstabs: ["Backstab", "robots"],
	bombResets: ["Send the bomb back", "times"],
	bossDamage: ["Deal", "damage to Tanks and Halloween bosses"],
	buildingsBuilt: ["Build", "buildings"],
	buildingsDestroyed: ["Destroy", "robot buildings"],
	captures: ["Make", "captures"],
	creditsCollected: ["Pick up", "credits"],
	damage: ["Deal", "damage"],
	damageTaken: ["Take", "damage"],
	giantsKilled: ["Destroy", "giant robots"],
	headshots: ["Land", "headshot kills"],
	healing: ["Heal", "health"],
	missionsCompleted: ["Complete", "missions"],
	revives: ["Revive", "fallen mercs"],
	robotsKilled: ["Destroy", "robots"],
	sentryBustersDestroyed: ["Destroy", "Sentry Busters"],
	tanksDestroyed: ["Help destroy", "Tanks"],
	wavesCleared: ["Clear", "waves"],
};

// Season and weapon mastery contracts carry their task as their description
// ("Land 40 headshot kills with the Sniper Rifle"); a Smissmas contract
// carries a story line, so its task is said from what it counts.
const TASK_DESCRIPTIONS: ReadonlySet<string> = new Set(
	[...SEASON_CONTRACTS, ...MASTERY_CONTRACTS].map((contract) => contract.id)
);

/** A season contract in plain words, such as "Destroy 250 robots". Other
 * contracts keep the description they were written with. */
export function objectiveLine(contract: ContractDefinition): string {
	const goal = STAT_GOALS[contract.statKey];
	if (
		contract.cadence !== "season" ||
		!goal ||
		TASK_DESCRIPTIONS.has(contract.id)
	) {
		return playerFacing(contract.description);
	}
	return `${goal[0]} ${contract.goal.toLocaleString("en-US")} ${goal[1]}`;
}

/** Progress on a contract with the thing it counts: "<count> of 250 robots". */
export function progressLine(contract: ContractDefinition): string {
	const count = `${Math.min(contract.progress, contract.goal).toLocaleString("en-US")} of ${contract.goal.toLocaleString("en-US")}`;
	const goal = STAT_GOALS[contract.statKey];
	return contract.cadence === "season" && goal ? `${count} ${goal[1]}` : count;
}

/**
 * What a contract pays, as its pay line says it: "+300 XP · 9 Australium
 * bars · Santa Hat · Tank buster". Its XP, the bars the API credits for it
 * (contractBars), a catalog item and the medal of a season contract.
 */
export function rewardLine(
	contract: BarPayingContract & {
		reward: { badge: string; bonusXp: number; cosmetic: string };
	}
): string {
	const { reward } = contract;
	const bars = contractBars(contract);
	const item = cosmeticItem(reward.cosmetic);
	return (
		[
			reward.bonusXp > 0 ? `+${reward.bonusXp.toLocaleString("en-US")} XP` : "",
			bars > 0 ? formatBars(bars) : "",
			item ? item.name : "",
			reward.badge,
		]
			.filter(Boolean)
			.join(" · ") || "No pay of its own"
	);
}

/** Short facts about one entry: "7 waves", "Advanced". */
export function entryFacts(entry: PlaylistEntry): readonly string[] {
	const facts: string[] = [];
	if (entry.mode === "expedition") {
		// Raid and Escort count points or legs, Civilian its Engineers, Defend
		// the Fort its minutes, Gauntlet its Spare Parts; an Expedition never
		// ends.
		facts.push(objectiveFact(entryObjective(entry)) || "Endless");
		if (isFullRosterEntry(entry)) {
			facts.push(FULL_ROSTER_LABEL);
		}
	} else if (entry.waves && entry.startWave > 1) {
		facts.push(`Waves ${entry.startWave} to ${entry.waves}`);
	} else if (entry.waves) {
		facts.push(`${entry.waves} waves`);
	}
	if (entry.difficulty) {
		facts.push(DIFFICULTY_LABELS[entry.difficulty] ?? entry.difficulty);
	}
	return facts;
}

const nameKey = (name: string): string =>
	name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The mission name under the order sheet's photo, or null when the entry has
 * none of its own: Expeditions, Gauntlet and the timed objectives run a map,
 * not a mission, so their title is the map name the photo already shows. */
export function missionHeading(entry: PlaylistEntry): string | null {
	return nameKey(entry.title) === nameKey(entry.mapLabel) ? null : entry.title;
}

/** The line under a board stamp's name: what the match asks. A stamp named
 * after its map does not name the map again. */
export function stampLine(entry: PlaylistEntry): string {
	const again = ` · ${entry.mapLabel}`;
	return missionHeading(entry) === null && entry.subtitle.endsWith(again)
		? entry.subtitle.slice(0, -again.length)
		: entry.subtitle;
}
