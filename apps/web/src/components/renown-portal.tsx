"use client";

// The frame every screen shares: masthead, the painted scene with the tabs,
// the wire, the page and the footer. It also owns the data: the portal
// snapshot, the live server list, the signed-in profile and the URL.

import { env } from "@renown/env/web";
import type {
	ActivityServer,
	GameModeId,
	LeaderboardEntry,
	LeaderboardSnapshot,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
	SpellShopItem,
	WeaponSlot,
} from "@renown/game-data";
import {
	findMapById,
	getPortalSnapshot,
	getSeasonLevelBadge,
	isPlaylistId,
} from "@renown/game-data";
import type { Route } from "next";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { type CSSProperties, useEffect, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { HostServerButton } from "./host-server-button";
import {
	type ActivityStatus,
	DEFAULT_PLAYLIST_ID,
	formatLocalStart,
	playlistRoute,
	useClock,
	useHydrated,
	usePlaylists,
} from "./playlist-data";
import { ContractsView } from "./portal/contracts-view";
import { ItemsView, type TokenInventory } from "./portal/items-view";
import { LoadoutView } from "./portal/loadout-view";
import { PassDialog, type PassDialogKind } from "./portal/pass-dialog";
import { PlayView } from "./portal/play-view";
import {
	DUCK_JOURNAL_IMAGE_URL,
	formatDuration,
	formatNumber,
	KEY_ART_URL,
	localBadgeAsset,
	SPELLBOOK_IMAGE_URL,
} from "./portal/shared";
import { StatsView } from "./portal/stats-view";
import { StoreView } from "./portal/store-view";
import SteamSignInButton from "./steam-sign-in-button";

type PortalTab =
	| "portal"
	| "loadout"
	| "inventory"
	| "stats"
	| "contracts"
	| "shop";

const LEADERBOARD_SCOPES = [
	"career",
	"mission",
	"season",
	"wave",
] as const satisfies readonly (keyof LeaderboardSnapshot)[];

const TABS: readonly { id: PortalTab; label: string }[] = [
	{ id: "portal", label: "Play" },
	{ id: "loadout", label: "Loadout" },
	{ id: "inventory", label: "Items" },
	{ id: "shop", label: "Store" },
	{ id: "contracts", label: "Contracts" },
	{ id: "stats", label: "Stats" },
];

/** Each tab looks at a different part of the same painted panorama. */
const SCENES: Readonly<
	Record<PortalTab, { line: string; panX: string; panY: string; title: string }>
> = {
	contracts: {
		line: "Objectives and pay",
		panX: "-5%",
		panY: "30%",
		title: "Contracts",
	},
	inventory: {
		line: "Your backpack",
		panX: "-3%",
		panY: "82%",
		title: "Items",
	},
	loadout: {
		line: "Nine mercs, three slots",
		panX: "5%",
		panY: "66%",
		title: "Loadout",
	},
	portal: {
		line: "The invasion has started",
		panX: "0%",
		panY: "42%",
		title: "Play",
	},
	shop: {
		line: "Mann Co. cosmetics, never power",
		panX: "4%",
		panY: "56%",
		title: "Store",
	},
	stats: { line: "Public records", panX: "0%", panY: "20%", title: "Stats" },
};

const TAB_ROUTES: Readonly<Record<PortalTab, Route>> = {
	contracts: "/contracts",
	inventory: "/items",
	loadout: "/loadout",
	portal: "/play",
	shop: "/mann-co",
	stats: "/stats",
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGameModeId(value: unknown): value is GameModeId {
	return value === "rift" || value === "expedition" || value === "aot";
}

function parseLeaderboardEntries(value: unknown): readonly LeaderboardEntry[] {
	if (!(isRecord(value) && Array.isArray(value.entries))) {
		return [];
	}
	return value.entries.flatMap((entry) => {
		if (
			!isRecord(entry) ||
			typeof entry.displayName !== "string" ||
			!entry.displayName.trim() ||
			typeof entry.rank !== "number" ||
			!Number.isInteger(entry.rank) ||
			entry.rank < 1 ||
			typeof entry.unit !== "string" ||
			!entry.unit.trim() ||
			typeof entry.value !== "number" ||
			!Number.isFinite(entry.value)
		) {
			return [];
		}
		const parsed: LeaderboardEntry = {
			displayName: entry.displayName,
			rank: entry.rank,
			unit: entry.unit,
			value: Math.max(0, entry.value),
		};
		if (typeof entry.mapId === "string") {
			parsed.mapId = entry.mapId;
		}
		if (isGameModeId(entry.mode)) {
			parsed.mode = entry.mode;
		}
		return [parsed];
	});
}

type LocationState = { playlist?: PlaylistId; tab: PortalTab };

/** The screen a URL stands for, so Back and Forward restore it. */
function locationState(pathname: string): LocationState | null {
	const path = pathname.replace(/\/+$/, "") || "/";
	if (path === "/") {
		return { tab: "portal" };
	}
	if (path === "/play") {
		return { playlist: DEFAULT_PLAYLIST_ID, tab: "portal" };
	}
	if (path === "/expeditions") {
		return { playlist: "expeditions", tab: "portal" };
	}
	const playMatch = path.match(/^\/play\/([a-z]+)$/);
	if (playMatch && isPlaylistId(playMatch[1])) {
		return { playlist: playMatch[1], tab: "portal" };
	}
	const tab = (Object.keys(TAB_ROUTES) as PortalTab[]).find(
		(key) => key !== "portal" && TAB_ROUTES[key] === path
	);
	return tab ? { tab } : null;
}

/** One line of news, built only from what the API reports. */
function wireItems(
	snapshot: PortalSnapshot,
	playlists: readonly PlaylistState[]
): { live: boolean; lines: readonly string[] } {
	const lines: string[] = [];
	const mercs = snapshot.activity.reduce(
		(total, server) => total + Math.max(0, server.players),
		0
	);
	const servers = snapshot.activity.length;
	if (mercs > 0) {
		lines.push(
			`${mercs} merc${mercs === 1 ? "" : "s"} deployed on ${servers} server${servers === 1 ? "" : "s"}`
		);
		for (const server of snapshot.activity.slice(0, 3)) {
			if (server.players > 0) {
				lines.push(
					`${server.label}: ${server.players} of ${server.maxPlayers} on ${findMapById(server.mapId)?.label ?? server.mapId}`
				);
			}
		}
	} else {
		lines.push("No mercs in the field right now");
	}
	if (snapshot.featuredEvent.multiplier > 1) {
		lines.push(
			`${snapshot.featuredEvent.label}: ${snapshot.featuredEvent.multiplier}x XP`
		);
	}
	for (const state of playlists) {
		lines.push(
			`${state.playlist.label} rotates ${formatLocalStart(state.current.endsAt)}`
		);
	}
	for (const run of snapshot.recentRuns
		.filter((entry) => entry.completed)
		.slice(0, 3)) {
		lines.push(
			`${run.displayName} cleared ${findMapById(run.mapId)?.label ?? run.mission} in ${formatDuration(run.durationSeconds)}`
		);
	}
	return { lines, live: mercs > 0 };
}

type RenownPortalProps = {
	initialMode?: GameModeId;
	initialOpen?: boolean;
	initialPlaylist?: PlaylistId;
	initialTab?: PortalTab;
};

export default function RenownPortal({
	initialMode = "rift",
	initialPlaylist,
	initialTab = "portal",
}: RenownPortalProps = {}) {
	const router = useRouter();
	const { data: session, isPending: authPending } = authClient.useSession();
	const isAuthenticated = Boolean(session?.user);
	const hydrated = useHydrated();
	const now = useClock();
	const [tab, setTab] = useState<PortalTab>(initialTab);
	const [playlistId, setPlaylistId] = useState<PlaylistId>(
		initialPlaylist ??
			(initialMode === "expedition" ? "expeditions" : DEFAULT_PLAYLIST_ID)
	);
	const [snapshot, setSnapshot] = useState<PortalSnapshot>(() =>
		getPortalSnapshot(new Date())
	);
	const [activityStatus, setActivityStatus] =
		useState<ActivityStatus>("loading");
	const [connecting, setConnecting] = useState<string | null>(null);
	const [inventory, setInventory] = useState<TokenInventory>({});
	const [spellShards, setSpellShards] = useState(snapshot.profile.spellShards);
	const [spellSlot, setSpellSlot] = useState<WeaponSlot>("primary");
	const [ownedSpellItems, setOwnedSpellItems] = useState<Set<string>>(
		() => new Set(snapshot.profile.ownedSpellItems)
	);
	const [passDialog, setPassDialog] = useState<PassDialogKind | null>(null);
	const playlists = usePlaylists(snapshot, now);

	// Tab changes update the URL in place: the whole portal is one component,
	// so a Next.js navigation would only remount it and refetch everything.
	function go(url: Route, title: string, replace = false) {
		if (window.location.pathname !== url) {
			if (replace) {
				window.history.replaceState(null, "", url);
			} else {
				window.history.pushState(null, "", url);
			}
		}
		document.title = `renown.tf - ${title}`;
	}
	function openPlaylist(id: PlaylistId, replace = false) {
		setPlaylistId(id);
		setTab("portal");
		go(playlistRoute(id), "Play", replace);
	}
	function openTab(nextTab: PortalTab) {
		if (nextTab === "portal") {
			openPlaylist(playlistId);
			return;
		}
		setTab(nextTab);
		go(TAB_ROUTES[nextTab], SCENES[nextTab].title);
		window.scrollTo({ top: 0 });
	}
	function openHome() {
		setTab("portal");
		go("/", "Play");
		window.scrollTo({ top: 0 });
	}
	useEffect(() => {
		function syncFromLocation() {
			const state = locationState(window.location.pathname);
			if (!state) {
				return;
			}
			setTab(state.tab);
			if (state.playlist) {
				setPlaylistId(state.playlist);
			}
		}
		window.addEventListener("popstate", syncFromLocation);
		return () => window.removeEventListener("popstate", syncFromLocation);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		async function load() {
			try {
				const response = await fetch(
					new URL("/api/renown/portal", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				if (!response.ok) {
					setActivityStatus((status) =>
						status === "ready" ? status : "error"
					);
					return;
				}
				const next = (await response.json()) as PortalSnapshot;
				if (next.featuredModes && next.today && next.week && next.progression) {
					setSnapshot(next);
					setSpellShards(next.progression.spellShards);
					if (Array.isArray(next.activity)) {
						setActivityStatus("ready");
					}
				}
				const leaderboardResponses = await Promise.all(
					LEADERBOARD_SCOPES.map(async (scope) => {
						const leaderboardResponse = await fetch(
							new URL(
								`/api/renown/leaderboards?scope=${scope}`,
								env.NEXT_PUBLIC_SERVER_URL
							),
							{ cache: "no-store", signal: controller.signal }
						);
						return {
							entries: leaderboardResponse.ok
								? parseLeaderboardEntries(
										await leaderboardResponse.json().catch(() => null)
									)
								: [],
							scope,
						};
					})
				);
				setSnapshot((current) => {
					const leaderboards: LeaderboardSnapshot = {
						...current.leaderboards,
					};
					for (const result of leaderboardResponses) {
						leaderboards[result.scope] = result.entries;
					}
					return { ...current, leaderboards };
				});
				if (isAuthenticated) {
					const profileResponse = await fetch(
						new URL("/api/renown/profile", env.NEXT_PUBLIC_SERVER_URL),
						{
							cache: "no-store",
							credentials: "include",
							signal: controller.signal,
						}
					);
					if (profileResponse.ok) {
						const profile =
							(await profileResponse.json()) as PortalSnapshot["profile"];
						setSnapshot((current) => ({ ...current, profile }));
						setSpellShards(profile.spellShards);
						setOwnedSpellItems(new Set(profile.ownedSpellItems));
					}
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setActivityStatus((status) => (status === "ready" ? status : "error"));
			}
		}
		void load();
		return () => controller.abort();
	}, [isAuthenticated]);
	// The live server list: fetched at once, then every 30 seconds while the
	// tab is visible, so the Play button never points at a stale server.
	useEffect(() => {
		const controller = new AbortController();
		async function refreshActivity() {
			if (document.visibilityState === "hidden") {
				return;
			}
			try {
				const response = await fetch(
					new URL("/api/renown/activity", env.NEXT_PUBLIC_SERVER_URL),
					{ cache: "no-store", signal: controller.signal }
				);
				if (!response.ok) {
					throw new Error(`activity ${response.status}`);
				}
				const activity = (await response.json()) as {
					servers?: PortalSnapshot["activity"];
				};
				if (Array.isArray(activity.servers)) {
					const servers = activity.servers;
					setSnapshot((current) => ({ ...current, activity: servers }));
					setActivityStatus("ready");
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setActivityStatus((status) => (status === "ready" ? status : "error"));
			}
		}
		void refreshActivity();
		const interval = window.setInterval(refreshActivity, 30_000);
		document.addEventListener("visibilitychange", refreshActivity);
		return () => {
			controller.abort();
			window.clearInterval(interval);
			document.removeEventListener("visibilitychange", refreshActivity);
		};
	}, []);
	useEffect(() => {
		if (!connecting) {
			return;
		}
		const timeout = window.setTimeout(() => setConnecting(null), 12_000);
		return () => window.clearTimeout(timeout);
	}, [connecting]);
	useEffect(() => {
		if (!passDialog) {
			return;
		}
		function closeOnEscape(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setPassDialog(null);
			}
		}
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [passDialog]);
	function join(server: ActivityServer) {
		if (!server.connectAddress || server.players >= server.maxPlayers) {
			toast.error("That server has no open slot any more");
			return;
		}
		setConnecting(server.id);
		toast.success(`Opening TF2 to join ${server.label}`);
		window.location.href = `steam://connect/${server.connectAddress}`;
	}
	async function buySpell(item: SpellShopItem, slot: WeaponSlot) {
		if (ownedSpellItems.has(item.id)) {
			return;
		}
		if (spellShards < item.costSpellShards) {
			toast.error(`You need ${item.costSpellShards} Spell Shards`);
			return;
		}
		try {
			const response = await fetch(
				new URL("/api/renown/spell-shop/purchase", env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({ itemId: item.id, slot }),
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					method: "POST",
				}
			);
			const result = (await response.json().catch(() => null)) as {
				error?: string;
				ownedSpellItems?: string[];
				spellShards?: number;
			} | null;
			if (!response.ok || typeof result?.spellShards !== "number") {
				throw new Error(
					result?.error ?? "Sign in with Steam to keep this spell"
				);
			}
			setSpellShards(result.spellShards);
			setOwnedSpellItems(new Set(result.ownedSpellItems ?? [item.id]));
			setSnapshot((current) => ({
				...current,
				profile: {
					...current.profile,
					ownedSpellItems: result.ownedSpellItems ?? [item.id],
					spellShards: result.spellShards ?? current.profile.spellShards,
				},
			}));
			toast.success(`${item.label} added to your ${slot} weapon`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not save this spell"
			);
		}
	}
	function signOut() {
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => {
					toast.success("Signed out");
					router.refresh();
				},
			},
		});
	}

	const scene = SCENES[tab];
	const progress = snapshot.progression;
	const seasonBadge = getSeasonLevelBadge(progress.seasonLevel);
	const wire = wireItems(snapshot, playlists);
	const openContracts = isAuthenticated
		? snapshot.seasonContracts.filter(
				(contract) => contract.progress < contract.goal
			).length
		: 0;

	return (
		<main className="rn-app" data-testid="renown-portal">
			<header className="rn-mast">
				<button
					aria-label="Renown, back to Play"
					className="rn-logo"
					onClick={openHome}
					type="button"
				>
					<span className="rn-logo__kicker">{snapshot.season.label}</span>
					<span className="rn-logo__word">
						Renown<b>.tf</b>
					</span>
				</button>

				{isAuthenticated ? (
					<>
						<div className="rn-purse">
							<button
								aria-label={`${progress.ducks} ducks. Open the Duck Pass`}
								onClick={() => setPassDialog("duck")}
								title="Ducks, earned from fast clears"
								type="button"
							>
								<Image
									alt=""
									height={24}
									src={DUCK_JOURNAL_IMAGE_URL}
									width={24}
								/>
								{formatNumber(progress.ducks)}
							</button>
							<span
								aria-label={`${spellShards} Spell Shards`}
								role="img"
								title="Spell Shards, earned from level ups"
							>
								<Image
									alt=""
									height={24}
									src={SPELLBOOK_IMAGE_URL}
									width={24}
								/>
								{formatNumber(spellShards)}
							</span>
						</div>
						<button
							className="rn-btn rn-btn--gold rn-btn--sm rn-mast__pass"
							onClick={() => setPassDialog("season")}
							type="button"
						>
							Pass {progress.seasonPassLevel}/{progress.seasonPassMaxLevel}
						</button>
					</>
				) : null}
				{isAuthenticated && session ? (
					<button
						className="rn-chip"
						data-auth-state="signed-in"
						onClick={() => openTab("inventory")}
						type="button"
					>
						<span className="rn-chip__face">
							{session.user.image ? (
								<Image
									alt=""
									height={38}
									src={session.user.image}
									unoptimized
									width={38}
								/>
							) : null}
							<Image
								alt={`${seasonBadge.grade} level ${seasonBadge.level}`}
								className="rn-chip__badge"
								height={26}
								src={localBadgeAsset(seasonBadge.imageUrl)}
								unoptimized
								width={26}
							/>
						</span>
						<span>
							<b>
								{(session.user.name || "Mercenary").replace("Mercenary ", "")}
							</b>
							<small>
								Season {progress.seasonLevel} · Career {progress.careerLevel}
							</small>
						</span>
					</button>
				) : null}
				{authPending ? (
					<span
						aria-live="polite"
						className="rn-mast__note"
						data-auth-state="loading"
						role="status"
					>
						Checking Steam
					</span>
				) : null}
				{authPending || isAuthenticated ? null : (
					<div data-auth-state="signed-out">
						<SteamSignInButton label="Sign in with Steam" />
					</div>
				)}
			</header>

			<div
				className="rn-scene"
				style={
					{ "--pan-x": scene.panX, "--pan-y": scene.panY } as CSSProperties
				}
			>
				<div className="rn-scene__plate">
					<Image alt="" fill priority sizes="115vw" src={KEY_ART_URL} />
				</div>
				<div className="rn-scene__title">
					<p>{scene.line}</p>
					<h1>{scene.title}</h1>
				</div>
				<nav aria-label="Main" className="rn-tabs">
					{TABS.map((entry) => (
						<button
							aria-current={entry.id === tab ? "page" : undefined}
							data-testid={`tab-${entry.id}`}
							key={entry.id}
							onClick={() => openTab(entry.id)}
							type="button"
						>
							{entry.label}
							{entry.id === "contracts" && openContracts > 0 ? (
								<span className="rn-count">{openContracts}</span>
							) : null}
						</button>
					))}
				</nav>
			</div>
			<div className="rn-scene-bar" />

			{hydrated ? (
				<div
					aria-label="News from the field"
					className={`rn-wire ${wire.live ? "" : "is-quiet"}`}
					role="group"
				>
					<b>{wire.live ? "Live" : "Board"}</b>
					<div className="rn-wire__track">
						<ul>
							{wire.lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
						<ul aria-hidden="true">
							{wire.lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					</div>
				</div>
			) : (
				<div className="rn-wire is-quiet">
					<b>Board</b>
				</div>
			)}

			<div className="rn-page">
				{hydrated && now !== null ? null : (
					<div aria-live="polite" className="rn-empty" role="status">
						<strong>Unfolding the field map</strong>
						<small>One moment.</small>
					</div>
				)}
				{hydrated && now !== null && tab === "portal" ? (
					<PlayView
						activityStatus={activityStatus}
						authenticated={isAuthenticated}
						connecting={connecting}
						now={now}
						onJoin={join}
						onOpenPass={() => setPassDialog("season")}
						onOpenTab={openTab}
						onSelectPlaylist={(id) => openPlaylist(id, true)}
						playlists={playlists}
						selectedId={playlistId}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "loadout" ? (
					<LoadoutView
						authenticated={isAuthenticated}
						inventory={inventory}
						onInventoryChange={setInventory}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "inventory" ? (
					<ItemsView
						authenticated={isAuthenticated}
						inventory={inventory}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "stats" ? (
					<StatsView snapshot={snapshot} />
				) : null}
				{hydrated && now !== null && tab === "contracts" ? (
					<ContractsView authenticated={isAuthenticated} snapshot={snapshot} />
				) : null}
				{hydrated && now !== null && tab === "shop" ? (
					<StoreView
						authenticated={isAuthenticated}
						onBuySpell={buySpell}
						onSpellSlotChange={setSpellSlot}
						ownedSpellItems={ownedSpellItems}
						snapshot={snapshot}
						spellShards={spellShards}
						spellSlot={spellSlot}
					/>
				) : null}
			</div>

			<footer className="rn-foot">
				<p>
					Renown is a fan project and is not affiliated with Valve Corporation.
					Team Fortress, the Team Fortress logo and all related art are
					trademarks of Valve Corporation.
				</p>
				<HostServerButton />
				{isAuthenticated ? (
					<button onClick={signOut} type="button">
						Sign out
					</button>
				) : null}
			</footer>

			{passDialog ? (
				<PassDialog
					authenticated={isAuthenticated}
					kind={passDialog}
					onClose={() => setPassDialog(null)}
					snapshot={snapshot}
				/>
			) : null}
		</main>
	);
}
