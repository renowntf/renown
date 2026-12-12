"use client";

// The frame every screen shares, laid out like a game's menu (shell.css):
// the top bar with the menu, then the lobby or a screen that scrolls inside
// the frame, then the status strip with the wire. The data lives in hooks
// (use-portal-data.ts, use-portal-nav.ts); this file wires them together.

import type { GameModeId, PlaylistId } from "@renown/game-data";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

import { ChatDock } from "./chat/chat-dock";
import { recruitNumber, useEnlistment } from "./enlistment";
import { useQuietReloadHold } from "./fresh-build";
import { useLaunch } from "./launch";
import { LobbyView } from "./lobby/lobby-view";
import { useMapUnlocks } from "./lobby/use-map-unlocks";
import { NotificationCenter } from "./notifications/notification-center";
import { type SavedPlayer, useOnline } from "./offline";
import {
	mapHeroImage,
	ServerNow,
	useClock,
	useHydrated,
	usePlaylists,
} from "./playlist-data";
import type { TokenInventory } from "./portal/items-view";
import { LobbyQueueContext } from "./portal/lobby-queue-context";
import { MatchmakingSettingsHost } from "./portal/matchmaking-settings";
import { PartyNotices } from "./portal/party-notices";
import { usePassEscape } from "./portal/pass-escape";
import { chosenMissionPhoto } from "./portal/play-state";
import { PortalScreen } from "./portal/portal-screens";
import { PostMatchQueue } from "./portal/post-match-queue";
import { useAutoConnect } from "./portal/ticket-action";
import { useSpellShop } from "./portal/use-spell-shop";
import { publishSeasonTheme } from "./season-theme";
import * as Lazy from "./shell/lazy-overlays";
import { LoadingScreen } from "./shell/loading-screen";
import { markSeen, tabMarkKey } from "./shell/new-marks";
import { NewsWire, portalWireLines, tfBirthdayOn } from "./shell/news-wire";
import { PortalMast } from "./shell/portal-mast";
import { PortalPage } from "./shell/portal-page";
import { QueueStatusBar } from "./shell/queue-status-bar";
import { Dock, type PortalTab, TABS } from "./shell/shell-tabs";
import { TabMarksWatch } from "./shell/tab-marks-watch";
import { eventScreenGone, menuTabs } from "./shell/tabs";
import { useBoardTabs } from "./shell/use-board-tabs";
import { useMenuKeys } from "./shell/use-menu-keys";
import { useScreenTurn } from "./shell/use-screen-turn";
import { useSeasonTab } from "./shell/use-season-tab";
import { playSound } from "./sound";
import { useLiveMatch } from "./use-live-match";
import { openMatchmakingSettings } from "./use-matchmaking-settings";
import { useParty } from "./use-party";
import { usePartyPings } from "./use-party-pings";
import { usePortalData } from "./use-portal-data";
import { usePortalNav } from "./use-portal-nav";
import { useQueue } from "./use-queue";
import { useServerJoin } from "./use-server-join";
import { useTradeBoard } from "./use-trades";

type RenownPortalProps = {
	/** The page's own name for its h1 (its title), while the screen it
	 * opened on is shown. Without one the lobby is "Renown lobby" and a
	 * screen takes its tab's name. */
	heading?: string;
	initialMode?: GameModeId;
	/** The mission picker open over the lobby on arrival (a Play address). */
	initialPicker?: boolean;
	/** The playlist a Play address chooses in the lobby. */
	initialPlaylist?: PlaylistId;
	initialTab?: PortalTab;
	/** The lobby's photograph worked out on the server (map-photos.ts
	 * lobbyPhoto), so the page's first paint already shows the picture the
	 * lobby keeps once it loads. */
	lobbyPhoto?: string;
	/** When the server drew the page: its screen is then drawn on the
	 * server too, at that time, and the browser takes it over unchanged. */
	serverNow?: number;
};

export default function RenownPortal({
	heading,
	initialMode = "rift",
	initialPicker = false,
	initialPlaylist,
	initialTab = "portal",
	lobbyPhoto,
	serverNow,
}: RenownPortalProps = {}) {
	const router = useRouter();
	const {
		data: session,
		isPending: authPending,
		refetch: refetchSession,
	} = authClient.useSession();
	const networkUp = useOnline();
	const sessionUser: SavedPlayer | null = session?.user
		? {
				id: session.user.id,
				image: session.user.image ?? null,
				name: session.user.name,
			}
		: null;
	const data = usePortalData({
		authPending,
		networkUp,
		refetchSession,
		serverNow,
		user: sessionUser,
	});
	const { dataAt, online, recordFor, saved, snapshot } = data;
	// Without a network the session cannot be checked, so the player who was
	// signed in last keeps their record on screen.
	const signedInPlayer: SavedPlayer | null =
		sessionUser ?? (online ? null : (saved?.player ?? null));
	const isAuthenticated = signedInPlayer !== null;
	const sessionUserId = sessionUser?.id ?? null;
	// The record on screen is this visitor's own: not the built-in defaults,
	// and not a visitor's answer that came back before the session did.
	const recordReady =
		!authPending &&
		recordFor !== undefined &&
		recordFor === (signedInPlayer?.id ?? null);
	const hydrated = useHydrated();
	const now = useClock() ?? serverNow ?? null;
	const nav = usePortalNav({
		initialMode,
		initialPlaylist,
		initialTab,
	});
	const { lobby, openHome, openTab, tab } = nav;
	// The live match page (/live), from the match bar and the lobby.
	const openLive = () => openTab("live");
	// The mission picked in the mission picker, for the lobby's order sheet.
	const [entryChoice, setEntryChoice] = useState<string | null>(null);
	// A map's lobby background unlocks with one cleared mission there.
	useMapUnlocks({
		authenticated: isAuthenticated,
		ready:
			!authPending && (!isAuthenticated || dataAt !== null || saved !== null),
		snapshot,
	});
	// The tokens the game server last reported for this player. They change in
	// the game, so the portal only shows them.
	const inventory: TokenInventory = snapshot.profile.tokens ?? {};
	const [duckPass, setDuckPass] = useState(false);
	const playlists = usePlaylists(snapshot, now);
	// The loading screen over the site while TF2 opens.
	const [launch, closeLaunch] = useLaunch();
	// The system menu, the one Escape opens from the lobby.
	const [menuOpen, setMenuOpen] = useState(false);
	// Which way the screen on show came in: from the left or from the right
	// of the one before it, in the menu's order.
	const turn = useScreenTurn(
		lobby ? -1 : TABS.findIndex((entry) => entry.id === tab)
	);
	// The tabs the menu shows: the holiday event's only while it runs, and
	// Stats and Records only while a board on them has rows.
	const shownTabs = menuTabs(useSeasonTab(), useBoardTabs());
	// After the event, its address (/event) opens Play rather than a screen
	// with no tab lit: the home page in its place (replace, so Back does not
	// come back here), with the home page's own title. Waits for hydration:
	// the page's built HTML knows only the season of its build day.
	const eventGone = hydrated && eventScreenGone(tab, shownTabs);
	// The tab on show is no longer new: its "!" goes (new-marks.ts).
	const hereEntry = shownTabs.find((entry) => entry.id === tab);
	const seenKey = lobby || !hereEntry ? null : tabMarkKey(hereEntry);
	useEffect(() => {
		if (seenKey) {
			markSeen(seenKey);
		}
	}, [seenKey]);
	useEffect(() => {
		if (eventGone) {
			router.replace("/");
		}
	}, [eventGone, router]);
	// The season dresses the site even with the snow switch's menu shut.
	const seasonThemeId = snapshot.seasonalTheme?.id;
	useEffect(() => {
		publishSeasonTheme(seasonThemeId);
	}, [seasonThemeId]);
	// Asked for only while some server has mercs on it.
	const live = useLiveMatch(
		online &&
			isAuthenticated &&
			snapshot.activity.some((server) => server.players > 0)
	);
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
	// Pings for the party and the queue, and each merc's matchmaking settings.
	usePartyPings(party);
	const matchmaking = party.availability === "ready";
	const steamId = party.status?.me.steamId ?? null;
	// One lobby queue for the whole portal, so a player who opens Loadout or
	// the Store while a server starts keeps their place and still gets TF2
	// opened when the slot is ready.
	const queue = useQueue(sessionUser !== null && online);
	useAutoConnect(queue.ticket);
	// No quiet reload for a new deploy while in the queue or a match is on
	// its way (fresh-build.tsx).
	useQuietReloadHold(Boolean(party.status?.queue) || queue.ticket !== null);
	const lobbyQueue =
		now === null ? null : { authenticated: sessionUser !== null, now, queue };
	// Trade offers and live invites. Asked for from every screen, so an
	// invite reaches a merc who is looking at the map. A live trade invite is
	// a notification card (notifications/).
	const [tradePostOpen, setTradePostOpen] = useState(false);
	const trades = useTradeBoard(
		online && sessionUserId !== null,
		tab === "inventory" && tradePostOpen
	);
	const tradesWaiting =
		(trades.board?.invites ?? []).length +
		(trades.board?.offers.filter(
			(offer) => offer.incoming && offer.status === "open"
		).length ?? 0);

	usePassEscape(duckPass, setDuckPass);
	function offlineRefusal(): boolean {
		if (online) {
			return false;
		}
		playSound("error");
		toast.error("You are offline. This needs a connection.");
		return true;
	}
	const spellShop = useSpellShop({
		offlineRefusal,
		ownedSpellItems: data.ownedSpellItems,
		setOwnedSpellItems: data.setOwnedSpellItems,
		setSnapshot: data.setSnapshot,
		setSpellShards: data.setSpellShards,
		spellShards: data.spellShards,
	});
	const { connecting, join } = useServerJoin({
		gateOpen: gate.open,
		offlineRefusal,
	});
	function signOut() {
		// The session lives on the server: signing out without a connection
		// would end nothing.
		if (offlineRefusal()) {
			return;
		}
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => {
					data.forgetOnDevice(signedInPlayer?.id ?? null);
					toast.success("Signed out");
					router.refresh();
				},
			},
		});
	}

	useMenuKeys({
		enabled: !duckPass && launch === null,
		lobby,
		onBack: openHome,
		onMenu: () => setMenuOpen(true),
		onTab: openTab,
		tab,
		tabs: shownTabs,
	});

	const birthday = tfBirthdayOn(now, hydrated);
	const wireLines = portalWireLines({
		birthday,
		dataAt,
		gate,
		online,
		playlists,
		snapshot,
	});
	const openContracts = isAuthenticated
		? snapshot.seasonContracts.filter(
				(contract) => contract.progress < contract.goal
			).length
		: 0;
	const tabCounts = {
		authenticated: isAuthenticated,
		live: live !== null,
		openContracts,
		tradesWaiting,
	};
	const you = signedInPlayer
		? {
				image: online ? signedInPlayer.image : null,
				name: (signedInPlayer.name || "Mercenary").replace("Mercenary ", ""),
			}
		: null;
	const ready = (hydrated || serverNow !== undefined) && now !== null;
	// The page's own heading holds while the screen it opened on is shown.
	const pageHeading = tab === initialTab ? heading : undefined;
	const signedInOnline = hydrated && online && sessionUserId !== null;
	const notices = (
		<>
			{hydrated ? <PartyNotices party={party} /> : null}
			<NotificationCenter
				enabled={signedInOnline}
				lead={<PostMatchQueue enabled={signedInOnline} variant="card" />}
				party={party}
				playlists={playlists}
				trades={trades}
			/>
		</>
	);
	// The match bar, and on every screen but the lobby the queue bar too.
	const statusBar = (show: "all" | "live") => (
		<QueueStatusBar
			live={live}
			onBack={openHome}
			onOpenLive={openLive}
			party={party}
			playlists={playlists}
			queue={queue}
			show={show}
		/>
	);
	const frame = (
		<main
			className="rn-app rn-frame"
			data-party={birthday.on ? "tf-birthday" : undefined}
			data-screen={lobby ? "lobby" : tab}
			data-testid="renown-portal"
		>
			<PortalMast
				authPending={authPending}
				dataAt={dataAt}
				online={online}
				onOpenDuckPass={() => setDuckPass(true)}
				onOpenHome={openHome}
				onOpenTab={openTab}
				player={signedInPlayer}
				snapshot={snapshot}
				spellShards={data.spellShards}
				tab={tab}
				tabCounts={tabCounts}
			/>

			{/* The system menu's button: at the end of the status strip, and on a
			    phone in the top bar. */}
			<button
				aria-haspopup="dialog"
				className="rn-menu"
				data-testid="system-menu-button"
				onClick={() => setMenuOpen(true)}
				type="button"
			>
				<kbd className="rn-key">Esc</kbd>
				<span>Menu</span>
			</button>

			{lobby ? (
				<div className="rn-stage" data-turn={turn}>
					<h1 className="sr-only">{pageHeading ?? "Renown lobby"}</h1>
					<div className="rn-stage__notices">
						{statusBar("live")}
						{notices}
					</div>
					{ready ? (
						<LobbyView
							activityStatus={data.activityStatus}
							authenticated={isAuthenticated}
							connecting={connecting}
							entryChoice={entryChoice}
							gate={gate}
							initialPicker={initialPicker}
							live={live}
							now={now ?? 0}
							onChooseEntry={setEntryChoice}
							onJoin={join}
							onOpenLive={openLive}
							onOpenTab={openTab}
							onSelectPlaylist={nav.setPlaylistId}
							party={party}
							playlists={playlists}
							recordReady={recordReady}
							selectedId={nav.playlistId}
							snapshot={snapshot}
							you={you}
						/>
					) : (
						<LoadingScreen
							card={{ kicker: "Renown", title: "Reporting for duty" }}
							missionPhoto={lobbyPhoto ?? mapHeroImage(undefined)}
							status="Loading the lobby"
						/>
					)}
				</div>
			) : (
				<PortalPage
					heading={pageHeading}
					hydrated={hydrated}
					key={tab}
					live={live !== null}
					notices={notices}
					onBack={openHome}
					ready={ready}
					status={tab === "live" ? null : statusBar("all")}
					tab={tab}
					turn={turn}
				>
					{ready && now !== null ? (
						<PortalScreen
							authenticated={isAuthenticated}
							inventory={inventory}
							live={live}
							missionPhoto={chosenMissionPhoto(
								playlists,
								nav.playlistId,
								entryChoice
							)}
							now={now}
							onOpenContracts={() => openTab("contracts")}
							onOpenPlay={openHome}
							onOpenRecords={nav.openRecords}
							onTradePage={(page) => setTradePostOpen(page === "trade")}
							onTradeTokens={(tokens) =>
								data.setSnapshot((current) => ({
									...current,
									profile: { ...current.profile, tokens },
								}))
							}
							playlists={playlists}
							recordsLocation={
								nav.recordsPath ??
								(hydrated
									? `${window.location.pathname}${window.location.search}`
									: "")
							}
							snapshot={snapshot}
							steamId={steamId}
							store={{
								authenticated: isAuthenticated,
								gate,
								onBuySpell: spellShop.buySpell,
								ownedSpellItems: data.ownedSpellItems,
								snapshot,
								spellShards: data.spellShards,
							}}
							tab={tab}
							trades={trades}
							you={{
								image: you?.image ?? null,
								name: you?.name ?? "Mercenary",
							}}
						/>
					) : null}
				</PortalPage>
			)}

			{launch ? (
				<Lazy.LaunchOverlay launch={launch} onClose={closeLaunch} />
			) : null}

			<NewsWire hydrated={hydrated} lines={wireLines} />

			{/* The global chat and the live counts, on every screen. */}
			<ChatDock enabled={hydrated && online} userId={sessionUserId} />

			{menuOpen ? (
				<Lazy.SystemMenu
					onClose={() => setMenuOpen(false)}
					onMatchmakingSettings={matchmaking ? openMatchmakingSettings : null}
					onSignOut={isAuthenticated ? signOut : null}
					seasonTheme={snapshot.seasonalTheme?.id}
				/>
			) : null}

			<MatchmakingSettingsHost enabled={matchmaking} />

			{/* On a phone the tabs move here, under the thumb. */}
			<Dock onOpen={openTab} tab={tab} {...tabCounts} />

			{/* What waits for the player, for the tabs' "!" marks. Asked again
			    each time the player leaves the Pass or Items, where a claim
			    clears it. */}
			{hydrated && online ? (
				<TabMarksWatch
					authenticated={isAuthenticated}
					key={tab === "pass" || tab === "inventory" ? tab : "away"}
					snapshot={snapshot}
				/>
			) : null}

			{duckPass ? (
				<Lazy.DuckPassDialog
					authenticated={isAuthenticated}
					onClose={() => setDuckPass(false)}
					snapshot={snapshot}
				/>
			) : null}
		</main>
	);
	// The Play block on the lobby reads the queue from here.
	return (
		<ServerNow value={serverNow ?? null}>
			<LobbyQueueContext value={lobbyQueue}>{frame}</LobbyQueueContext>
		</ServerNow>
	);
}
