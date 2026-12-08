"use client";

// Playlist data for the Play screen: the hydration-safe clock, the playlist
// windows from the API (or the shared schedule when the API is older than
// playlists), and the helpers that turn them into text. No markup lives here.

import type {
	ActivityServer,
	ContractDefinition,
	MetalPayingContract,
	ModifierDefinition,
	ModifierId,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	contractMetalScrap,
	cosmeticItem,
	findWorkshopMap,
	formatMetalScrap,
	getPlaylistState,
	getPlaylistStates,
	isModifierId,
	isPlaylistId,
	MASTERY_CONTRACTS,
	MODIFIERS,
	SEASON_CONTRACTS,
	teamSize,
} from "@renown/game-data";
import type { Route } from "next";
import { useMemo, useSyncExternalStore } from "react";

import {
	entryObjective,
	GAUNTLET_STARS_RULE,
	objectiveFact,
	objectiveRoute,
} from "./objective-rules";

// Every map shows a scene from inside the map. Foundry's and Viaduct's .png
// are overhead plans (the Foundry Route banner uses one), so these two use a
// scene of their own.
export const MAP_HERO_IMAGE_URLS: Readonly<Record<string, string>> = {
	cp_badlands: "/assets/maps/cp_badlands.png",
	cp_foundry: "/assets/maps/cp_foundry-scene.jpg",
	ctf_2fort: "/assets/maps/ctf_2fort.png",
	koth_viaduct: "/assets/maps/koth_viaduct-scene.jpg",
	mvm_bigrock: "/assets/maps/mvm_bigrock.png",
	mvm_coaltown: "/assets/maps/mvm_coaltown.png",
	mvm_decoy: "/assets/maps/mvm_decoy.png",
	mvm_ghost_town: "/assets/maps/mvm_ghost_town.png",
	mvm_mannhattan: "/assets/maps/mvm_mannhattan.png",
	mvm_mannworks: "/assets/maps/mvm_mannworks.png",
	mvm_rottenburg: "/assets/maps/mvm_rottenburg.png",
	pl_upward: "/assets/maps/pl_upward.png",
};

export function mapHeroImage(mapId: string | undefined): string {
	return (
		(mapId ? MAP_HERO_IMAGE_URLS[mapId] : undefined) ??
		// A Steam Workshop map shows the picture its author published.
		(mapId ? findWorkshopMap(mapId)?.image : undefined) ??
		"/assets/maps/mvm_mannworks.png"
	);
}

export type ActivityStatus = "loading" | "ready" | "error" | "offline";

export const DEFAULT_PLAYLIST_ID: PlaylistId = "missions";

export const COUNTDOWN_PREFIX: Readonly<Record<PlaylistId, string>> = {
	blitz: "New map in",
	elite: "New rules in",
	escort: "New maps in",
	expeditions: "New maps in",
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

export function playlistRoute(id: PlaylistId): Route {
	return (id === DEFAULT_PLAYLIST_ID ? "/play" : `/play/${id}`) as Route;
}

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

/** The current time, ticking every second; null on the server and while hydrating. */
export function useClock(): number | null {
	return useSyncExternalStore<number | null>(
		subscribeClock,
		readClock,
		() => null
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
 * over to the next one without waiting for a refetch.
 */
export function usePlaylists(
	snapshot: PortalSnapshot,
	now: number | null
): readonly PlaylistState[] {
	const fromApi = snapshot.playlists as readonly unknown[] | undefined;
	const base = useMemo<readonly PlaylistState[]>(() => {
		const usable = Array.isArray(fromApi)
			? fromApi.filter(isUsablePlaylistState)
			: [];
		return usable.length > 0 ? usable : getPlaylistStates(new Date());
	}, [fromApi]);
	if (now === null) {
		return base;
	}
	return base.map((state) => {
		if (now < Date.parse(state.current.endsAt)) {
			return state;
		}
		if (now < Date.parse(state.next.endsAt)) {
			return {
				current: state.next,
				next: getPlaylistState(state.playlist.id, new Date(state.next.endsAt))
					.current,
				playlist: state.playlist,
			};
		}
		return getPlaylistState(state.playlist.id, new Date(now));
	});
}

/** Which playlist a live server counts toward. Servers older than playlists run the default one for their mode. */
export function serverPlaylistId(server: ActivityServer): PlaylistId {
	if (isPlaylistId(server.playlistId)) {
		return server.playlistId;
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
		(server) =>
			Boolean(server.connectAddress) && server.players < server.maxPlayers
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

export function formatLocalStart(iso: string): string {
	return new Date(iso).toLocaleString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		weekday: "short",
	});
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

export function findContract(
	snapshot: PortalSnapshot,
	contractId: string | null
): ContractDefinition | null {
	if (!contractId) {
		return null;
	}
	const pools: readonly ContractDefinition[][] = [
		[...snapshot.missionContracts],
		snapshot.weeklyMissions.map((rotation) => rotation.mission),
		snapshot.dailyExpeditions.map((rotation) => rotation.contract),
		[snapshot.dailyMission.contract],
	];
	for (const pool of pools) {
		const match = pool.find((contract) => contract.id === contractId);
		if (match) {
			return match;
		}
	}
	return null;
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
 * What a contract pays, as its pay line says it: "+300 XP · 1 Refined ·
 * Santa Hat · Tank buster". Its XP, the metal the API credits for it
 * (contractMetalScrap), a catalog item and the medal of a season contract.
 */
export function rewardLine(
	contract: MetalPayingContract & {
		reward: { badge: string; bonusXp: number; cosmetic: string };
	}
): string {
	const { reward } = contract;
	const metal = contractMetalScrap(contract);
	const item = cosmeticItem(reward.cosmetic);
	return (
		[
			reward.bonusXp > 0 ? `+${reward.bonusXp.toLocaleString("en-US")} XP` : "",
			metal > 0 ? formatMetalScrap(metal) : "",
			item ? item.name : "",
			reward.badge,
		]
			.filter(Boolean)
			.join(" · ") || "No pay of its own"
	);
}

export function routeRule(
	playlistId: PlaylistId,
	entry: PlaylistEntry
): { label: string; text: string } {
	const objective = objectiveRoute(playlistId, entry);
	if (objective) {
		return { label: objective.label, text: objective.text };
	}
	if (entryObjective(entry) === "gauntlet") {
		return { label: GAUNTLET_STARS_RULE.label, text: GAUNTLET_STARS_RULE.text };
	}
	if (entry.mode === "expedition") {
		return { label: "Stars", text: "One star for every 10 waves survived" };
	}
	if (playlistId === "missions" && entry.waves) {
		return {
			label: "Stars",
			text: `1 star for a clear, 5 for the fastest ${entry.waves}-wave time`,
		};
	}
	if (entry.waves && entry.startWave > 1) {
		return {
			label: "Route",
			text: `Waves ${entry.startWave} to ${entry.waves}, boss wave included`,
		};
	}
	return {
		label: "Route",
		text: entry.waves ? `All ${entry.waves} waves` : "Endless waves",
	};
}

/** Short facts about one entry: "7 waves", "Advanced". */
export function entryFacts(entry: PlaylistEntry): readonly string[] {
	const facts: string[] = [];
	if (entry.mode === "expedition") {
		// Raid and Escort count points or legs, Gauntlet its Spare Parts; an
		// Expedition never ends.
		facts.push(objectiveFact(entryObjective(entry)) || "Endless");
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
