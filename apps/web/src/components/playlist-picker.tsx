"use client";

// The Play screen: one tile per playlist, a hero for the selected playlist,
// its current maps, the next rotation, and a PLAY button that only connects
// to a real server the API reports. Every time-based string here renders after
// hydration (see useHydrated/useClock), so the server HTML never disagrees
// with the first client render.

import type {
	ActivityServer,
	ContractDefinition,
	ModifierId,
	PlaylistDefinition,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	findMapById,
	getPlaylistState,
	getPlaylistStates,
	isModifierId,
	isPlaylistId,
	MODIFIERS,
} from "@renown/game-data";
import {
	Clock3,
	Infinity as InfinityIcon,
	Radio,
	Rocket,
	Skull,
	Star,
	Target,
	Users,
	Zap,
} from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

export const MAP_HERO_IMAGE_URLS: Readonly<Record<string, string>> = {
	cp_badlands: "/assets/maps/cp_badlands.png",
	cp_foundry: "/assets/maps/cp_foundry.png",
	ctf_2fort: "/assets/maps/ctf_2fort.png",
	koth_viaduct: "/assets/maps/koth_viaduct.png",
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
		"/assets/maps/mvm_mannworks.png"
	);
}

export type ActivityStatus = "loading" | "ready" | "error";

export const DEFAULT_PLAYLIST_ID: PlaylistId = "missions";

export const PLAYLIST_ICONS: Readonly<Record<PlaylistId, typeof Zap>> = {
	blitz: Rocket,
	elite: Skull,
	expeditions: InfinityIcon,
	missions: Zap,
};

const COUNTDOWN_PREFIX: Readonly<Record<PlaylistId, string>> = {
	blitz: "NEW MAP IN",
	elite: "NEW MODIFIERS IN",
	expeditions: "NEW MAPS IN",
	missions: "NEW ROUTES IN",
};

const DIFFICULTY_LABELS: Readonly<Record<string, string>> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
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

function modifierInfo(id: ModifierId) {
	return MODIFIERS.find((modifier) => modifier.id === id) ?? null;
}

function windowModifiers(modifiers: readonly unknown[]) {
	return modifiers
		.filter(isModifierId)
		.map(modifierInfo)
		.filter((modifier) => modifier !== null);
}

export function entryMapSummary(state: PlaylistState): string {
	const [first, ...rest] = state.current.entries;
	if (!first) {
		return state.playlist.cadenceLabel;
	}
	return rest.length > 0
		? `${first.mapLabel} · +${rest.length} more`
		: first.mapLabel;
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

/** "3D 13H" for long waits, "1:12:05" inside a day. */
export function formatCountdown(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const days = Math.floor(total / 86_400);
	const hours = Math.floor((total % 86_400) / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;
	if (days > 0) {
		return `${days}D ${hours}H`;
	}
	return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

function formatLocalStart(iso: string): string {
	return new Date(iso).toLocaleString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		weekday: "short",
	});
}

function formatMultiplier(value: number): string {
	return `${Number.isInteger(value) ? value : value.toFixed(2).replace(/0$/, "")}X XP`;
}

function partySize(playlist: PlaylistDefinition): string {
	return playlist.minPlayers > 1
		? `${playlist.minPlayers}-${playlist.maxPlayers} mercs`
		: `Up to ${playlist.maxPlayers} mercs`;
}

function findContract(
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

function playerFacing(value: string): string {
	return value
		.replace(/\bmvm_[a-z0-9_]+\b/gi, "this map")
		.replace(/\bpopulation file\b/gi, "route");
}

function cosmeticLabel(value: string): string {
	const match = value.match(/^mvm_([a-z0-9_]+?)-(.*)$/i);
	if (!match) {
		return value.replaceAll("-", " ");
	}
	const map = findMapById(`mvm_${match[1]}`);
	const name = (match[2] ?? "")
		.replaceAll("-", " ")
		.replace(/\b\w/g, (letter) => letter.toUpperCase());
	return `${name}${map ? ` · ${map.label}` : ""}`;
}

function rewardLine(contract: ContractDefinition): string {
	const reward = contract.reward;
	return (
		[
			reward.bonusXp > 0 ? `+${reward.bonusXp.toLocaleString("en-US")} XP` : "",
			reward.cosmetic ? cosmeticLabel(reward.cosmetic) : "",
			reward.badge,
			reward.title,
		]
			.filter(Boolean)
			.join(" · ") || "Profile cosmetic"
	);
}

function routeRule(
	playlistId: PlaylistId,
	entry: PlaylistEntry
): { label: string; text: string } {
	if (entry.mode === "expedition") {
		return { label: "Stars", text: "One star for every 10 waves survived" };
	}
	if (playlistId === "missions" && entry.waves) {
		return {
			label: "Stars",
			text: `1★ for a clear · 5★ for the fastest ${entry.waves}-wave time`,
		};
	}
	if (entry.waves && entry.startWave > 1) {
		return {
			label: "Route",
			text: `Waves ${entry.startWave}-${entry.waves}, boss wave included`,
		};
	}
	return {
		label: "Route",
		text: entry.waves ? `All ${entry.waves} waves` : "Endless waves",
	};
}

/* ------------------------------------------------------------------------ */
/* Pieces                                                                    */
/* ------------------------------------------------------------------------ */

function ModifierChip({
	id,
	label,
	description,
	short,
}: {
	description: string;
	id: string;
	label: string;
	short: string;
}) {
	const tipId = `modifier-tip-${id}`;
	return (
		<button aria-describedby={tipId} className="pl-mod" type="button">
			<Zap aria-hidden="true" />
			<strong>{label}</strong>
			<small>{short}</small>
			<span className="pl-mod__tip" id={tipId} role="tooltip">
				{description}
			</span>
		</button>
	);
}

function PlayAction({
	activity,
	activityStatus,
	connecting,
	onJoin,
	onSelectPlaylist,
	playlists,
	selected,
}: {
	activity: readonly ActivityServer[];
	activityStatus: ActivityStatus;
	connecting: string | null;
	onJoin: (server: ActivityServer) => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	playlists: readonly PlaylistState[];
	selected: PlaylistState;
}) {
	const id = selected.playlist.id;
	const servers = playlistServers(activity, id);
	const server = joinableServer(activity, id);
	if (activityStatus === "loading" && activity.length === 0) {
		return (
			<div className="pl-play is-waiting" data-testid="play-action">
				<button className="pl-play__button" disabled type="button">
					<span>CHECKING SERVERS…</span>
				</button>
				<p>Asking Mann Co. which servers are up.</p>
			</div>
		);
	}
	if (server?.connectAddress) {
		const isConnecting = connecting === server.id;
		return (
			<div className="pl-play is-ready" data-testid="play-action">
				<button
					className="pl-play__button"
					data-testid="play-button"
					onClick={() => onJoin(server)}
					type="button"
				>
					<span>{isConnecting ? "LAUNCHING TF2…" : "PLAY"}</span>
					<small>
						{server.players}/{server.maxPlayers} MERCS · {server.label}
					</small>
				</button>
				<p>
					{isConnecting ? (
						<>
							Nothing opened? Start Steam, or type{" "}
							<code>connect {server.connectAddress}</code> in the TF2 console.
						</>
					) : (
						<>
							Joins a live {selected.playlist.label} server
							{server.mission ? ` · ${server.mission}` : ""}.
						</>
					)}
				</p>
			</div>
		);
	}
	const alternative = playlists.find(
		(state) =>
			state.playlist.id !== id && joinableServer(activity, state.playlist.id)
	);
	const full = servers.length > 0;
	const unreachable = activityStatus === "error" && activity.length === 0;
	let headline = "NO SERVER ON THIS PLAYLIST RIGHT NOW";
	if (unreachable) {
		headline = "SERVER LIST UNREACHABLE";
	} else if (full) {
		headline = `ALL ${selected.playlist.label.toUpperCase()} SERVERS ARE FULL`;
	}
	return (
		<div className="pl-play is-empty" data-testid="play-action">
			<button
				className="pl-play__button"
				data-testid="play-button"
				disabled
				type="button"
			>
				<span>{headline}</span>
			</button>
			<p>
				{unreachable
					? "Mann Co. could not reach the server list, so PLAY stays off. Retrying every 30 seconds."
					: full
						? `${servers.length} server${servers.length === 1 ? "" : "s"} up, every slot taken. A slot opens when a merc leaves.`
						: `Nobody is running ${selected.playlist.label} right now. This board checks again every 30 seconds.`}
			</p>
			{alternative ? (
				<button
					className="pl-play__alt"
					onClick={() => onSelectPlaylist(alternative.playlist.id)}
					type="button"
				>
					{alternative.playlist.label} has a live server with open slots
				</button>
			) : null}
		</div>
	);
}

/* ------------------------------------------------------------------------ */
/* Picker                                                                    */
/* ------------------------------------------------------------------------ */

export function PlaylistPicker({
	activityStatus,
	connecting,
	now,
	onJoin,
	onSelectPlaylist,
	playlists,
	selectedId,
	snapshot,
}: {
	activityStatus: ActivityStatus;
	connecting: string | null;
	now: number;
	onJoin: (server: ActivityServer) => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	playlists: readonly PlaylistState[];
	selectedId: PlaylistId;
	snapshot: PortalSnapshot;
}) {
	const selected =
		playlists.find((state) => state.playlist.id === selectedId) ?? playlists[0];
	const [entryChoice, setEntryChoice] = useState<string | null>(null);
	// A new playlist or a new window resets the map choice.
	const windowKey = selected
		? `${selected.playlist.id}:${selected.current.key}`
		: "";
	const [entryWindow, setEntryWindow] = useState(windowKey);
	if (entryWindow !== windowKey) {
		setEntryWindow(windowKey);
		setEntryChoice(null);
	}
	const activity = snapshot.activity;
	const totalMercs = activity.reduce(
		(total, server) => total + Math.max(0, server.players),
		0
	);
	useEffect(() => {
		if (!selected) {
			return;
		}
		for (const entry of selected.current.entries) {
			const image = new window.Image();
			image.src = mapHeroImage(entry.mapId);
		}
	}, [selected]);
	if (!selected) {
		return (
			<section className="pl-picker" data-testid="playlist-picker">
				<p className="pl-empty">No playlists are enabled right now.</p>
			</section>
		);
	}
	const { current, next, playlist } = selected;
	const entry =
		current.entries.find((candidate) => candidate.id === entryChoice) ??
		current.entries[0] ??
		null;
	const modifiers = windowModifiers(current.modifiers);
	const nextModifiers = windowModifiers(next.modifiers);
	const contract = entry ? findContract(snapshot, entry.contractId) : null;
	const liveMapIds = new Set(
		playlistServers(activity, playlist.id).map((server) => server.mapId)
	);
	const Icon = PLAYLIST_ICONS[playlist.id];
	const remaining = Date.parse(current.endsAt) - now;
	const nextStartsIn = Date.parse(next.startsAt) - now;
	return (
		<section
			className="pl-picker"
			data-accent={playlist.accent}
			data-testid="playlist-picker"
		>
			<header className="pl-picker__head">
				<div>
					<div className="pl-eyebrow">SEASON 0 · CHOOSE A PLAYLIST</div>
					<h1>Play</h1>
				</div>
				<span
					className={`pl-online ${totalMercs > 0 ? "is-live" : ""}`}
					data-testid="mercs-online"
				>
					<Radio aria-hidden="true" />
					{activityStatus === "loading" && activity.length === 0
						? "CHECKING SERVERS"
						: activityStatus === "error" && activity.length === 0
							? "SERVER LIST OFFLINE"
							: totalMercs > 0
								? `${totalMercs} MERC${totalMercs === 1 ? "" : "S"} ONLINE`
								: "NO MERCS ONLINE"}
				</span>
			</header>
			<div aria-label="Playlists" className="pl-tiles" role="tablist">
				{playlists.map((state) => {
					const TileIcon = PLAYLIST_ICONS[state.playlist.id];
					const isSelected = state.playlist.id === playlist.id;
					const mercs = mercsOnPlaylist(activity, state.playlist.id);
					const servers = playlistServers(activity, state.playlist.id).length;
					const tileModifiers = windowModifiers(state.current.modifiers);
					return (
						<button
							aria-controls="playlist-panel"
							aria-selected={isSelected}
							className={`pl-tile ${isSelected ? "is-selected" : ""}`}
							data-accent={state.playlist.accent}
							data-playlist={state.playlist.id}
							key={state.playlist.id}
							onClick={() => onSelectPlaylist(state.playlist.id)}
							role="tab"
							type="button"
						>
							<span className="pl-tile__media">
								<Image
									alt=""
									className="pl-tile__art"
									fill
									loading="eager"
									sizes="(max-width: 760px) 50vw, 240px"
									src={mapHeroImage(state.current.entries[0]?.mapId)}
								/>
								<span className="pl-tile__shade" />
								<span className="pl-tile__top">
									<span className="pl-tile__icon">
										<TileIcon aria-hidden="true" />
									</span>
									{state.playlist.xpMultiplier > 1 ? (
										<span className="pl-xp">
											{formatMultiplier(state.playlist.xpMultiplier)}
										</span>
									) : null}
								</span>
								<span className="pl-countdown" role="timer">
									<Clock3 aria-hidden="true" />
									<span>{COUNTDOWN_PREFIX[state.playlist.id]}</span>
									<b>
										{formatCountdown(Date.parse(state.current.endsAt) - now)}
									</b>
								</span>
							</span>
							<span className="pl-tile__plate">
								<strong>{state.playlist.label}</strong>
								<small>{state.playlist.tagline}</small>
								{tileModifiers.length > 0 ? (
									<span className="pl-tile__mods">
										{tileModifiers.map((modifier) => (
											<span key={modifier.id} title={modifier.description}>
												{modifier.label}
											</span>
										))}
									</span>
								) : null}
								<span
									className={`pl-tile__status ${mercs > 0 ? "is-live" : ""}`}
								>
									<Users aria-hidden="true" />
									{servers === 0
										? "No server up"
										: `${mercs} merc${mercs === 1 ? "" : "s"} · ${servers} server${servers === 1 ? "" : "s"}`}
								</span>
							</span>
						</button>
					);
				})}
			</div>
			<div
				aria-label={`${playlist.label} playlist`}
				className="pl-hero"
				id="playlist-panel"
				role="tabpanel"
			>
				<Image
					alt=""
					className="pl-hero__art"
					fill
					key={entry?.mapId ?? "none"}
					priority
					sizes="(max-width: 760px) 100vw, 1000px"
					src={mapHeroImage(entry?.mapId)}
				/>
				<div className="pl-hero__shade" />
				<div className="pl-hero__topline">
					<span className="pl-badge">
						<Icon aria-hidden="true" />
						{playlist.label}
					</span>
					<span className="pl-countdown pl-countdown--big" role="timer">
						<Clock3 aria-hidden="true" />
						{COUNTDOWN_PREFIX[playlist.id]} <b>{formatCountdown(remaining)}</b>
					</span>
				</div>
				<div className="pl-hero__body">
					<div className="pl-hero__copy">
						<div className="pl-eyebrow">
							{playlist.cadenceLabel}
							{entry ? ` · ${entry.subtitle}` : ""}
						</div>
						<h2>{entry?.title ?? playlist.label}</h2>
						<p>{playlist.description}</p>
						<div className="pl-facts">
							<span>
								<Users aria-hidden="true" />
								{partySize(playlist)}
							</span>
							<span>
								<Clock3 aria-hidden="true" />
								{playlist.durationLabel}
							</span>
							{playlist.xpMultiplier > 1 ? (
								<span className="pl-xp">
									{formatMultiplier(playlist.xpMultiplier)}
								</span>
							) : null}
						</div>
						<ul aria-label="Rules" className="pl-rules">
							{playlist.rules.map((rule) => (
								<li key={rule}>{rule}</li>
							))}
						</ul>
						{modifiers.length > 0 ? (
							<div
								aria-label="Active modifiers"
								className="pl-mods"
								role="group"
							>
								{modifiers.map((modifier) => (
									<ModifierChip key={modifier.id} {...modifier} />
								))}
							</div>
						) : null}
					</div>
					<PlayAction
						activity={activity}
						activityStatus={activityStatus}
						connecting={connecting}
						onJoin={onJoin}
						onSelectPlaylist={onSelectPlaylist}
						playlists={playlists}
						selected={selected}
					/>
				</div>
			</div>
			<section aria-label="Maps in this rotation" className="pl-section">
				<div className="pl-section__head">
					<h3>
						This rotation · {current.entries.length} map
						{current.entries.length === 1 ? "" : "s"}
					</h3>
					<span>Ends {formatLocalStart(current.endsAt)}</span>
				</div>
				<div className="pl-maps">
					{current.entries.map((candidate) => {
						const isSelected = candidate.id === entry?.id;
						return (
							<button
								aria-pressed={isSelected}
								className={`pl-map ${isSelected ? "is-selected" : ""}`}
								key={candidate.id}
								onClick={() => setEntryChoice(candidate.id)}
								type="button"
							>
								<Image
									alt=""
									className="pl-map__art"
									fill
									sizes="(max-width: 760px) 70vw, 220px"
									src={mapHeroImage(candidate.mapId)}
								/>
								<span className="pl-map__shade" />
								<span className="pl-map__tags">
									{candidate.difficulty ? (
										<span
											className={`pl-difficulty pl-difficulty--${candidate.difficulty}`}
										>
											{DIFFICULTY_LABELS[candidate.difficulty] ??
												candidate.difficulty}
										</span>
									) : null}
									{liveMapIds.has(candidate.mapId) ? (
										<span className="pl-live-tag">LIVE</span>
									) : null}
								</span>
								<span className="pl-map__copy">
									<strong>{candidate.title}</strong>
									<small>{candidate.subtitle}</small>
								</span>
							</button>
						);
					})}
				</div>
			</section>
			{entry ? (
				<section
					aria-label="Selected map details"
					className="pl-detail"
					data-testid="playlist-entry-detail"
				>
					<div className="pl-detail__cell">
						<span>
							<Star aria-hidden="true" /> {routeRule(playlist.id, entry).label}
						</span>
						<strong>{routeRule(playlist.id, entry).text}</strong>
					</div>
					{contract ? (
						<>
							<div className="pl-detail__cell">
								<span>
									<Target aria-hidden="true" /> Contract
								</span>
								<strong>{contract.title}</strong>
								<small>{playerFacing(contract.description)}</small>
							</div>
							<div className="pl-detail__cell">
								<span>Reward</span>
								<strong>{rewardLine(contract)}</strong>
							</div>
						</>
					) : (
						<>
							<div className="pl-detail__cell">
								<span>Map</span>
								<strong>{entry.mapLabel}</strong>
								<small>
									{modifiers.length > 0
										? `Modifiers: ${modifiers.map((modifier) => modifier.label).join(", ")}`
										: "No modifiers"}
								</small>
							</div>
							<div className="pl-detail__cell">
								<span>Payout</span>
								<strong>
									{playlist.xpMultiplier > 1
										? `${formatMultiplier(playlist.xpMultiplier)} from credits`
										: "Credits are Renown XP"}
								</strong>
							</div>
						</>
					)}
				</section>
			) : null}
			<section aria-label="Up next" className="pl-next">
				<div className="pl-next__head">
					<span className="pl-eyebrow">UP NEXT</span>
					<strong>
						Starts in {formatCountdown(nextStartsIn)} ·{" "}
						{formatLocalStart(next.startsAt)}
					</strong>
				</div>
				<div className="pl-next__maps">
					{next.entries.map((candidate) => (
						<span className="pl-next__map" key={candidate.id}>
							<Image
								alt=""
								height={36}
								src={mapHeroImage(candidate.mapId)}
								width={58}
							/>
							<span>
								<strong>{candidate.title}</strong>
								<small>{candidate.subtitle}</small>
							</span>
						</span>
					))}
				</div>
				{nextModifiers.length > 0 ? (
					<div className="pl-next__mods">
						{nextModifiers.map((modifier) => (
							<span key={modifier.id} title={modifier.description}>
								{modifier.label}
							</span>
						))}
					</div>
				) : null}
			</section>
		</section>
	);
}
