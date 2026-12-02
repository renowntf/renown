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
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { HostServerButton } from "./host-server-button";
import { recruitNumber, useEnlistment } from "./enlistment";
import {
	forgetPlayer,
	formatSavedAt,
	loadLastPlayerPortal,
	loadSavedPortal,
	type SavedPlayer,
	type SavedPortal,
	savePortal,
	useOnline,
} from "./offline";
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
import { recruitsLine } from "./portal/enlist-action";
import { ItemsView, type TokenInventory } from "./portal/items-view";
import { LoadoutView } from "./portal/loadout-view";
import { PassDialog, type PassDialogKind } from "./portal/pass-dialog";
import { PartyNotices } from "./portal/party-notices";
import { PlayView } from "./portal/play-view";
import { RecordsView } from "./portal/records-view";
import {
	DUCK_JOURNAL_IMAGE_URL,
	formatDuration,
	formatNumber,
	Glyph,
	type GlyphName,
	KEY_ART_URL,
	localBadgeAsset,
	SPELL_SHARD_IMAGE_URL,
} from "./portal/shared";
import { StatsView } from "./portal/stats-view";
import { AchievementsView } from "./portal/achievements-view";
import { MyShowcase } from "./showcase";
import { StoreView } from "./portal/store-view";
import SteamSignInButton from "./steam-sign-in-button";
import { playSound } from "./sound";
import { SoundToggle } from "./sound-board";
import { useLiveMatch } from "./use-live-match";
import { useParty } from "./use-party";
import { useTradeBoard } from "./use-trades";

type PortalTab =
	| "portal"
	| "loadout"
	| "inventory"
	| "stats"
	| "records"
	| "contracts"
	| "shop";

const LEADERBOARD_SCOPES = [
	"career",
	"mission",
	"season",
	"wave",
] as const satisfies readonly (keyof LeaderboardSnapshot)[];

const TABS: readonly { glyph: GlyphName; id: PortalTab; label: string }[] = [
	{ glyph: "tab-play", id: "portal", label: "Play" },
	{ glyph: "tab-loadout", id: "loadout", label: "Loadout" },
	{ glyph: "tab-items", id: "inventory", label: "Items" },
	{ glyph: "tab-store", id: "shop", label: "Store" },
	{ glyph: "tab-contracts", id: "contracts", label: "Contracts" },
	{ glyph: "tab-stats", id: "stats", label: "Stats" },
	{ glyph: "tab-records", id: "records", label: "Records" },
];

/** The phone tab bar: five slots under the thumb, Play raised in the
 * middle with two on each side. Items and Stats each hold two screens and
 * open a small menu: Items and Store, Stats and Records. */
interface DockSlot {
	/** The first tab is the one the slot shows when none of its tabs is open. */
	tabs: readonly PortalTab[];
}

const DOCK_SLOTS: readonly DockSlot[] = [
	{ tabs: ["loadout"] },
	{ tabs: ["inventory", "shop"] },
	{ tabs: ["portal"] },
	{ tabs: ["contracts"] },
	{ tabs: ["stats", "records"] },
];

function tabEntry(id: PortalTab) {
	const entry = TABS.find((candidate) => candidate.id === id);
	if (!entry) {
		throw new Error(`No tab ${id}`);
	}
	return entry;
}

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
	records: {
		line: "World records and personal bests",
		panX: "-4%",
		panY: "30%",
		title: "Records",
	},
	stats: { line: "Public records", panX: "0%", panY: "20%", title: "Stats" },
};

const TAB_ROUTES: Readonly<Record<PortalTab, Route>> = {
	contracts: "/contracts",
	inventory: "/items",
	loadout: "/loadout",
	portal: "/play",
	records: "/records",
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
	// Every records screen (a board, a run, a merc) is the Records tab.
	if (path === "/records" || path.startsWith("/records/")) {
		return { tab: "records" };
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
): readonly string[] {
	const lines: string[] = [];
	const mercs = snapshot.activity.reduce(
		(total, server) => total + Math.max(0, server.players),
		0
	);
	if (mercs > 0) {
		lines.push(`${mercs} merc${mercs === 1 ? "" : "s"} in the field`);
	}
	for (const server of snapshot.activity.slice(0, 3)) {
		if (server.players > 0) {
			lines.push(
				`${server.label}: ${server.players} of ${server.maxPlayers} on ${findMapById(server.mapId)?.label ?? server.mapId}`
			);
		}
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
	return lines;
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
	const {
		data: session,
		isPending: authPending,
		refetch: refetchSession,
	} = authClient.useSession();
	const networkUp = useOnline();
	// The browser can say it is online while nothing gets through (a dead
	// Wi-Fi, a captive portal). A request that fails at the network level
	// counts as offline too, until one gets through again.
	const [apiDown, setApiDown] = useState(false);
	const online = networkUp && !apiDown;
	// The data last saved on this device, shown at once and whenever there is
	// no network. Without a network the session cannot be checked, so the
	// player who was signed in last keeps their record on screen.
	const [saved, setSaved] = useState<SavedPortal | null>(null);
	const offlinePlayer =
		online || session?.user ? null : (saved?.player ?? null);
	const signedInPlayer: SavedPlayer | null = session?.user
		? {
				id: session.user.id,
				image: session.user.image ?? null,
				name: session.user.name,
			}
		: offlinePlayer;
	const isAuthenticated = signedInPlayer !== null;
	/** True once this visit got data from the network: only that is saved. */
	const fresh = useRef(false);
	/** When the data on screen came from the API. */
	const [dataAt, setDataAt] = useState<number | null>(null);
	const hydrated = useHydrated();
	const now = useClock();
	const [tab, setTab] = useState<PortalTab>(initialTab);
	const [playlistId, setPlaylistId] = useState<PlaylistId>(
		initialPlaylist ??
			(initialMode === "expedition" ? "expeditions" : DEFAULT_PLAYLIST_ID)
	);
	// The records screen on show: its path and query. Read from the address
	// once the page runs in the browser.
	const [recordsPath, setRecordsPath] = useState<string | null>(null);
	// The phone bar's open menu: the index of its slot, or null.
	const [dockMenu, setDockMenu] = useState<number | null>(null);
	// A new screen, however it was reached, closes the menu.
	useEffect(() => {
		setDockMenu(null);
	}, [tab]);
	const [snapshot, setSnapshot] = useState<PortalSnapshot>(() =>
		getPortalSnapshot(new Date())
	);
	const [activityStatus, setActivityStatus] =
		useState<ActivityStatus>("loading");
	const [connecting, setConnecting] = useState<string | null>(null);
	// The tokens the game server last reported for this player. They change in
	// the game, so the portal only shows them.
	const inventory: TokenInventory = snapshot.profile.tokens ?? {};
	const [spellShards, setSpellShards] = useState(snapshot.profile.spellShards);
	const [spellSlot, setSpellSlot] = useState<WeaponSlot>("primary");
	const [ownedSpellItems, setOwnedSpellItems] = useState<Set<string>>(
		() => new Set(snapshot.profile.ownedSpellItems)
	);
	const [passDialog, setPassDialog] = useState<PassDialogKind | null>(null);
	const playlists = usePlaylists(snapshot, now);
	// Asked for only while some server has mercs on it.
	const live = useLiveMatch(
		online &&
			isAuthenticated &&
			snapshot.activity.some((server) => server.players > 0)
	);
	const sessionUserId = session?.user?.id ?? null;
	// Before the servers open, signing in puts the account on the list.
	const gate = useEnlistment(
		sessionUserId,
		!authPending && online,
		(enlistment) => {
			playSound("notify");
			toast.success(
				`You are on the list. Recruit ${recruitNumber(enlistment.number)}`
			);
		}
	);
	// The party, its invites and the mission queue, also from every screen.
	const party = useParty(sessionUserId, !authPending && online);
	// Trade offers and live invites. Asked for from every screen, so an
	// invite reaches a merc who is looking at the map.
	const [tradePostOpen, setTradePostOpen] = useState(false);
	const trades = useTradeBoard(
		online && sessionUserId !== null,
		tab === "inventory" && tradePostOpen
	);
	const tradeInvites = trades.board?.invites ?? [];
	const tradesWaiting =
		tradeInvites.length +
		(trades.board?.offers.filter(
			(offer) => offer.incoming && offer.status === "open"
		).length ?? 0);
	const newestInvite = tradeInvites[0];
	const announcedInvite = useRef<string | null>(null);
	useEffect(() => {
		if (!newestInvite || announcedInvite.current === newestInvite.id) {
			return;
		}
		announcedInvite.current = newestInvite.id;
		playSound("notify");
		toast(`${newestInvite.partner.displayName} wants to trade live`, {
			action: {
				label: "Go to Trading",
				onClick: () => {
					openTab("inventory");
					window.location.hash = "trade";
				},
			},
			duration: 20_000,
		});
	}, [newestInvite]);

	// Shows the saved data before the network answers, and instead of it when
	// there is none. The live server list is not restored: it would offer
	// servers that may be gone.
	useEffect(() => {
		if (authPending) {
			return;
		}
		let found: SavedPortal | null;
		if (sessionUserId) {
			found = loadSavedPortal(sessionUserId);
		} else if (online) {
			found = loadSavedPortal(null);
		} else {
			found = loadLastPlayerPortal() ?? loadSavedPortal(null);
		}
		setSaved(found);
		if (found && !fresh.current) {
			setSnapshot({ ...found.snapshot, activity: [] });
			setSpellShards(found.snapshot.profile.spellShards);
			setOwnedSpellItems(new Set(found.snapshot.profile.ownedSpellItems));
			setDataAt(found.savedAt);
		}
	}, [authPending, sessionUserId, online]);

	// Keeps what the API sent for the next visit, per player.
	const sessionName = session?.user?.name ?? "";
	const sessionImage = session?.user?.image ?? null;
	useEffect(() => {
		if (fresh.current && !authPending && online) {
			savePortal(
				sessionUserId
					? { id: sessionUserId, image: sessionImage, name: sessionName }
					: null,
				snapshot
			);
		}
	}, [snapshot, authPending, online, sessionUserId, sessionName, sessionImage]);

	// Back online: check the session again, so a signed-in player is not
	// shown as signed out for the rest of the visit.
	const wasOnline = useRef(online);
	useEffect(() => {
		if (online && !wasOnline.current) {
			void refetchSession();
		}
		wasOnline.current = online;
	}, [online, refetchSession]);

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
	/** Opens a records screen: a board, a run, a merc or the hub. */
	function openRecords(href: string) {
		const { pathname, search } = window.location;
		if (`${pathname}${search}` !== href) {
			window.history.pushState(null, "", href);
		}
		document.title = `renown.tf - ${SCENES.records.title}`;
		setRecordsPath(href);
		// A new screen starts at the top; a filter or a page of the same
		// screen keeps its place.
		if (tab !== "records" || href.split("?")[0] !== pathname) {
			setTab("records");
			window.scrollTo({ top: 0 });
		}
	}
	function openTab(nextTab: PortalTab) {
		if (nextTab === "portal") {
			openPlaylist(playlistId);
			return;
		}
		if (nextTab === "records") {
			openRecords(TAB_ROUTES.records);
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
			if (state.tab === "records") {
				setRecordsPath(`${window.location.pathname}${window.location.search}`);
			}
		}
		window.addEventListener("popstate", syncFromLocation);
		return () => window.removeEventListener("popstate", syncFromLocation);
	}, []);
	useEffect(() => {
		if (!networkUp) {
			setActivityStatus("offline");
			return;
		}
		// The server list keeps asking while the API is unreachable. When it
		// gets through, this runs again.
		if (apiDown) {
			return;
		}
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
					fresh.current = true;
					setDataAt(Date.now());
					// This answer carries no servers of its own, so it must not wipe
					// the list the activity request has already brought.
					setSnapshot((current) =>
						current.activity.length > 0 && !next.activity?.length
							? { ...next, activity: current.activity }
							: next
					);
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
				if (sessionUserId) {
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
				if (error instanceof TypeError) {
					setApiDown(true);
					setActivityStatus("offline");
					return;
				}
				setActivityStatus((status) => (status === "ready" ? status : "error"));
			}
		}
		void load();
		return () => controller.abort();
	}, [sessionUserId, networkUp, apiDown]);
	// The live server list: fetched at once, then every 30 seconds while the
	// tab is visible, so the Play button never points at a stale server.
	useEffect(() => {
		if (!networkUp) {
			// The list from before may name servers that are gone by now.
			setSnapshot((current) =>
				current.activity.length > 0 ? { ...current, activity: [] } : current
			);
			setActivityStatus("offline");
			return;
		}
		setActivityStatus((status) => (status === "offline" ? "loading" : status));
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
				setApiDown(false);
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
				if (error instanceof TypeError) {
					setApiDown(true);
					setSnapshot((current) =>
						current.activity.length > 0 ? { ...current, activity: [] } : current
					);
					setActivityStatus("offline");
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
	}, [networkUp]);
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
				playSound("panel-close");
				setPassDialog(null);
			}
		}
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [passDialog]);
	function offlineRefusal(): boolean {
		if (online) {
			return false;
		}
		playSound("error");
		toast.error("You are offline. This needs a connection.");
		return true;
	}
	function join(server: ActivityServer) {
		if (offlineRefusal()) {
			return;
		}
		if (!gate.open) {
			playSound("locked");
			toast.error("The servers are not open yet");
			return;
		}
		if (!server.connectAddress || server.players >= server.maxPlayers) {
			playSound("error");
			toast.error("That server has no open slot any more");
			return;
		}
		playSound("join");
		setConnecting(server.id);
		toast.success(`Opening TF2 to join ${server.label}`);
		window.location.href = `steam://connect/${server.connectAddress}`;
	}
	async function buySpell(item: SpellShopItem, slot: WeaponSlot) {
		if (ownedSpellItems.has(item.id) || offlineRefusal()) {
			return;
		}
		if (spellShards < item.costSpellShards) {
			playSound("locked");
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
			playSound("bought");
			toast.success(`${item.label} added to your ${slot} weapon`);
		} catch (error) {
			playSound("error");
			toast.error(
				error instanceof Error ? error.message : "Could not save this spell"
			);
		}
	}
	/** Drops this player's saved record from the device. */
	function forgetOnDevice() {
		fresh.current = false;
		if (signedInPlayer) {
			forgetPlayer(signedInPlayer.id);
		}
		setSaved(null);
		setSnapshot(getPortalSnapshot(new Date()));
		setDataAt(null);
	}
	function signOut() {
		// The session lives on the server: signing out without a connection
		// would end nothing.
		if (offlineRefusal()) {
			return;
		}
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => {
					forgetOnDevice();
					toast.success("Signed out");
					router.refresh();
				},
			},
		});
	}

	const scene = SCENES[tab];
	const progress = snapshot.progression;
	const seasonBadge = getSeasonLevelBadge(progress.seasonLevel);
	const recruits = recruitsLine(gate.recruits);
	const board = [
		...(gate.status === "ready" && !gate.open
			? [
					gate.me
						? `The servers are not open yet. You are recruit ${recruitNumber(gate.me.number)}`
						: "The servers are not open yet. Sign in to enlist",
					...(recruits ? [recruits] : []),
				]
			: []),
		...wireItems(snapshot, playlists),
	];
	const wireLines = online
		? board
		: [
				dataAt
					? `Offline. Showing what was saved ${formatSavedAt(dataAt)}`
					: "Offline. Nothing saved on this device yet",
				...board,
			];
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

				<SoundToggle />
				{isAuthenticated ? (
					<>
						<div className="rn-purse">
							<button
								aria-label={`${progress.ducks} ducks. Open the Duck Pass`}
								data-sound="quack"
								onClick={() => setPassDialog("duck")}
								title="Ducks: earned for fast mission clears. They unlock Duck Pass rewards."
								type="button"
							>
								<Image
									alt=""
									height={24}
									src={DUCK_JOURNAL_IMAGE_URL}
									width={24}
								/>
								{formatNumber(progress.ducks)}
								<small>{progress.ducks === 1 ? "duck" : "ducks"}</small>
							</button>
							<span
								aria-label={`${spellShards} Spell Shards`}
								role="img"
								title="Spell Shards: earned when you level up. Spend them on spells in the Store."
							>
								<Image
									alt=""
									height={24}
									src={SPELL_SHARD_IMAGE_URL}
									unoptimized
									width={24}
								/>
								{formatNumber(spellShards)}
								<small>shards</small>
							</span>
						</div>
						<button
							className="rn-btn rn-btn--gold rn-btn--sm rn-mast__pass"
							onClick={() => setPassDialog("season")}
							title={`Season pass level ${progress.seasonPassLevel} of ${progress.seasonPassMaxLevel}. Earn XP this season to level it; every level unlocks a reward.`}
							type="button"
						>
							Season pass · Lv {progress.seasonPassLevel}
						</button>
					</>
				) : null}
				{online ? null : (
					<span
						aria-live="polite"
						className="rn-mast__note"
						data-offline="true"
						role="status"
					>
						<span className="rn-tag rn-tag--red">Offline</span>
						{dataAt ? ` Saved ${formatSavedAt(dataAt)}` : null}
					</span>
				)}
				{signedInPlayer ? (
					<button
						className="rn-chip"
						data-auth-state="signed-in"
						onClick={() => openTab("inventory")}
						type="button"
					>
						<span className="rn-chip__face">
							{/* The Steam picture is on Steam's servers. */}
							{signedInPlayer.image && online ? (
								<Image
									alt=""
									height={38}
									src={signedInPlayer.image}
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
								{(signedInPlayer.name || "Mercenary").replace("Mercenary ", "")}
							</b>
							<small
								title={`Level ${progress.seasonLevel} this season, level ${progress.careerLevel} over your whole career`}
							>
								Season Lv {progress.seasonLevel} · Career Lv{" "}
								{progress.careerLevel}
							</small>
						</span>
					</button>
				) : null}
				{authPending && online ? (
					<span
						aria-live="polite"
						className="rn-mast__note"
						data-auth-state="loading"
						role="status"
					>
						Checking Steam
					</span>
				) : null}
				{/* Signing in goes through Steam, which needs a connection. */}
				{authPending || isAuthenticated || !online ? null : (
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
					<p>{tab === "portal" && live ? "You are deployed" : scene.line}</p>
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
							{entry.id === "portal" && live ? (
								<span className="lv-dot" role="img" aria-label="In a match" />
							) : null}
							{entry.id === "contracts" && openContracts > 0 ? (
								<span className="rn-count">{openContracts}</span>
							) : null}
							{entry.id === "inventory" && tradesWaiting > 0 ? (
								<span className="rn-count">{tradesWaiting}</span>
							) : null}
						</button>
					))}
				</nav>
			</div>
			<div className="rn-scene-bar" />

			{hydrated ? (
				<div aria-label="News from the field" className="rn-wire" role="group">
					<div className="rn-wire__track">
						<ul>
							{wireLines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
						<ul aria-hidden="true">
							{wireLines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					</div>
				</div>
			) : (
				<div className="rn-wire" />
			)}

			<div className="rn-page">
				{hydrated && now !== null ? null : (
					<div aria-live="polite" className="rn-empty" role="status">
						<strong>Unfolding the field map</strong>
						<small>One moment.</small>
					</div>
				)}
				{hydrated ? <PartyNotices party={party} /> : null}
				{hydrated && now !== null && tab === "portal" ? (
					<PlayView
						activityStatus={activityStatus}
						authenticated={isAuthenticated}
						connecting={connecting}
						gate={gate}
						live={live}
						now={now}
						onJoin={join}
						onOpenPass={() => setPassDialog("season")}
						onOpenRecords={openRecords}
						onOpenTab={openTab}
						onSelectPlaylist={(id) => openPlaylist(id, true)}
						party={party}
						playlists={playlists}
						selectedId={playlistId}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "loadout" ? (
					<LoadoutView
						authenticated={isAuthenticated}
						inventory={inventory}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "inventory" ? (
					<ItemsView
						authenticated={isAuthenticated}
						inventory={inventory}
						onPageChange={(page) => setTradePostOpen(page === "trade")}
						onTradeTokens={(tokens) =>
							setSnapshot((current) => ({
								...current,
								profile: { ...current.profile, tokens },
							}))
						}
						snapshot={snapshot}
						trades={trades}
						you={{
							image: online ? (signedInPlayer?.image ?? null) : null,
							name: (signedInPlayer?.name || "Mercenary").replace(
								"Mercenary ",
								""
							),
						}}
					/>
				) : null}
				{hydrated && now !== null && tab === "stats" ? (
					<StatsView
						achievements={
							<AchievementsView
								authenticated={isAuthenticated}
								inventory={inventory}
								showcase={
									<MyShowcase
										authenticated={isAuthenticated}
										inventory={inventory}
										snapshot={snapshot}
									/>
								}
								snapshot={snapshot}
							/>
						}
						records={
							<RecordsView
								authenticated={isAuthenticated}
								location={TAB_ROUTES.records}
								mySteamId={party.status?.me.steamId ?? null}
								now={now}
								onNavigate={openRecords}
								seasonFallback={snapshot.season.id}
							/>
						}
						snapshot={snapshot}
					/>
				) : null}
				{hydrated && now !== null && tab === "records" ? (
					<RecordsView
						authenticated={isAuthenticated}
						location={
							recordsPath ??
							`${window.location.pathname}${window.location.search}`
						}
						mySteamId={party.status?.me.steamId ?? null}
						now={now}
						onNavigate={openRecords}
						seasonFallback={snapshot.season.id}
					/>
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

			{/* On a phone the tabs move here, under the thumb. */}
			{dockMenu === null ? null : (
				<button
					aria-label="Close the menu"
					className="rn-dock__scrim"
					onClick={() => setDockMenu(null)}
					type="button"
				/>
			)}
			<nav
				aria-label="Main"
				className="rn-dock"
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						setDockMenu(null);
					}
				}}
			>
				{DOCK_SLOTS.map((slot, index) => {
					const shown = tabEntry(
						slot.tabs.find((id) => id === tab) ?? slot.tabs[0]
					);
					const here = slot.tabs.includes(tab);
					const isPlay = shown.id === "portal";
					const isMenu = slot.tabs.length > 1;
					const count = (id: PortalTab) =>
						id === "contracts"
							? openContracts
							: id === "inventory"
								? tradesWaiting
								: 0;
					const slotCount = slot.tabs.reduce((sum, id) => sum + count(id), 0);
					return (
						<button
							aria-current={here ? "page" : undefined}
							aria-expanded={isMenu ? dockMenu === index : undefined}
							aria-haspopup={isMenu ? "menu" : undefined}
							className={isPlay ? "rn-dock__play" : undefined}
							data-testid={`dock-${slot.tabs[0]}`}
							key={slot.tabs[0]}
							onClick={() => {
								if (isMenu) {
									setDockMenu(dockMenu === index ? null : index);
									return;
								}
								setDockMenu(null);
								openTab(shown.id);
							}}
							type="button"
						>
							<span className="rn-dock__icon">
								{/* Play's icon is the bolt, on a RED coin. */}
								<Glyph name={isPlay ? "bolt" : shown.glyph} />
								{slotCount > 0 ? (
									<span className="rn-count">{slotCount}</span>
								) : null}
							</span>
							<span className="rn-dock__label">{shown.label}</span>
						</button>
					);
				})}
				{dockMenu === null ? null : (
					<div
						aria-label={tabEntry(DOCK_SLOTS[dockMenu].tabs[0]).label}
						className="rn-dock__menu"
						data-side={dockMenu < 2 ? "left" : "right"}
						role="menu"
					>
						{DOCK_SLOTS[dockMenu].tabs.map((id) => {
							const entry = tabEntry(id);
							const count =
								id === "inventory" ? tradesWaiting : id === "contracts" ? openContracts : 0;
							return (
								<button
									aria-current={id === tab ? "page" : undefined}
									data-testid={`dock-menu-${id}`}
									key={id}
									onClick={() => {
										setDockMenu(null);
										openTab(id);
									}}
									role="menuitem"
									type="button"
								>
									<span className="rn-dock__icon">
										<Glyph name={entry.glyph} />
									</span>
									<span className="rn-dock__item">
										<b>{entry.label}</b>
										<small>{SCENES[id].line}</small>
									</span>
									{count > 0 ? <span className="rn-count">{count}</span> : null}
								</button>
							);
						})}
					</div>
				)}
			</nav>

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
