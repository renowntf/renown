"use client";

// The frame every screen shares, laid out like a game's menu (shell.css):
// the top bar, then the lobby or a screen that scrolls inside the frame,
// then the status strip with the wire. This file wires the data hooks up.

import type { GameModeId, PlaylistId } from "@renown/game-data";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { toast } from "sonner";

import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import { ChatDock } from "./chat/chat-dock";
import { recruitNumber, useEnlistment } from "./enlistment";
import { useLaunch } from "./launch";
import { useLaunchWatch } from "./launch-watch";
import { useAccountLook } from "./lobby/use-account-look";
import { useMapUnlocks } from "./lobby/use-map-unlocks";
import { NotificationCenter } from "./notifications/notification-center";
import { playerOf, type SavedPlayer, useOnline } from "./offline";
import {
	mapHeroImage,
	ServerNow,
	useHydrated,
	usePlaylists,
} from "./playlist-data";
import { useExpeditionLaunch } from "./portal/expedition-launch";
import type { TokenInventory } from "./portal/items-view";
import * as Home from "./portal/lazy-home";
import { LobbyQueueContext } from "./portal/lobby-queue-context";
import { MatchmakingSettingsHost } from "./portal/matchmaking-settings-host";
import { PartyNotices } from "./portal/party-notices";
import { chosenMissionPhoto } from "./portal/play-state";
import { PortalScreen } from "./portal/portal-screens";
import { RecordsNav } from "./portal/records-parts";
import { useAutoConnect } from "./portal/ticket-action";
import { useSpellShop } from "./portal/use-spell-shop";
import { useQueueHolds } from "./queue-holds";
import { isOwnRecord, portalRecord } from "./record-state";
import { publishSeasonTheme } from "./season-theme";
import * as Lazy from "./shell/lazy-overlays";
import { LoadingScreen } from "./shell/loading-screen";
import { NewsWire, portalWireLines, useTfBirthday } from "./shell/news-wire";
import { PortalMast } from "./shell/portal-mast";
import { PortalPage } from "./shell/portal-page";
import { Dock, type PortalTab, TABS } from "./shell/shell-tabs";
import { SystemMenuButton } from "./shell/system-menu-button";
import { TabMarks } from "./shell/tab-marks-watch";
import { eventScreenGone, menuTabs } from "./shell/tabs";
import { useBoardTabs } from "./shell/use-board-tabs";
import { useMenuKeys } from "./shell/use-menu-keys";
import { useScreenTurn } from "./shell/use-screen-turn";
import { useSeasonTab } from "./shell/use-season-tab";
import { playSound } from "./sound";
import { waitingTrades } from "./trade-state";
import { useLiveMatch } from "./use-live-match";
import { openMatchmakingSettings } from "./use-matchmaking-settings";
import { useMercMark } from "./use-merc-mark";
import { useParty } from "./use-party";
import { usePartyPings } from "./use-party-pings";
import { usePortalData } from "./use-portal-data";
import { usePortalNav } from "./use-portal-nav";
import { useQueue } from "./use-queue";
import { useServerJoin } from "./use-server-join";
import { useSignOut } from "./use-sign-out";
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
	/** The records address the page was asked for (path and query), for the
	 * server's HTML; the browser reads its own. */
	recordsAddress?: string;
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
	recordsAddress = "",
	serverNow,
}: RenownPortalProps = {}) {
	const zone = useTimeZone();
	const router = useRouter();
	const {
		data: session,
		isPending: authPending,
		refetch: refetchSession,
	} = useSession();
	const networkUp = useOnline();
	const sessionUser = playerOf(session?.user);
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
	useMercMark(isAuthenticated, authPending);
	// The record on screen is this visitor's own: not the built-in defaults,
	// and not a visitor's answer that came back before the session did.
	const recordReady = isOwnRecord({
		authPending,
		recordFor,
		userId: signedInPlayer?.id ?? null,
	});
	const hydrated = useHydrated();
	// The page has a time to show: its own, or the one it was drawn at. The
	// clock itself ticks in the countdowns (countdown.tsx), not up here.
	const ready = hydrated || serverNow !== undefined;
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
	// The lobby background and loading screen equipped on the account.
	useAccountLook({ authenticated: isAuthenticated, ready: !authPending });
	// The tokens the game server last reported for this player. They change in
	// the game, so the portal only shows them.
	const inventory: TokenInventory = snapshot.profile.tokens ?? {};
	const playlists = usePlaylists(snapshot, serverNow);
	// The loading screen over the site while TF2 opens.
	const [launch, closeLaunch] = useLaunch();
	// The system menu, the one Escape opens from the lobby.
	const [menuOpen, setMenuOpen] = useState(false);
	// A transition, so a slow phone answers the tap before it draws the menu.
	const openMenu = () => startTransition(() => setMenuOpen(true));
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
	// Asked for while some server has mercs on it, and every few seconds in
	// the minutes after Play, Join or Rejoin opened TF2.
	const launchWatch = useLaunchWatch();
	const live = useLiveMatch({
		busy: snapshot.activity.some((server) => server.players > 0),
		signedIn: online && isAuthenticated,
		watching: launchWatch,
	});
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
	useAutoConnect(queue.ticket, party.availability);
	useExpeditionLaunch(party.status?.queue ?? null);
	// No quiet reload for a new deploy while queued, and no lobby music once
	// a game is found (queue-holds.ts).
	useQueueHolds(party.status?.queue, queue.ticket, live !== null);
	const lobbyQueue = ready
		? { authenticated: sessionUser !== null, queue }
		: null;
	// Trade offers and live invites. Asked for from every screen, so an
	// invite reaches a merc who is looking at the map. A live trade invite is
	// a notification card (notifications/).
	const [tradePostOpen, setTradePostOpen] = useState(false);
	const trades = useTradeBoard(
		signedInPlayer?.id ?? null,
		online && sessionUserId !== null,
		tab === "inventory" && tradePostOpen,
		data.retry
	);
	const tradesWaiting = waitingTrades(trades.board);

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
		onUnsure: data.retry,
		ownedSpellItems: data.ownedSpellItems,
		setOwnedSpellItems: data.setOwnedSpellItems,
		setSnapshot: data.setSnapshot,
		walletOpen: isAuthenticated && online,
	});
	const { connecting, join } = useServerJoin({
		gateOpen: gate.open,
		offlineRefusal,
	});
	const signOut = useSignOut({
		offlineRefusal,
		onSignedOut: () => {
			data.forgetOnDevice(signedInPlayer?.id ?? null);
			router.refresh();
		},
		userId: signedInPlayer?.id ?? null,
	});

	useMenuKeys({
		enabled: launch === null,
		lobby,
		onBack: openHome,
		onMenu: openMenu,
		onTab: openTab,
		tab,
		tabs: shownTabs,
	});

	const birthday = useTfBirthday(hydrated, serverNow);
	const wireLines = portalWireLines({
		birthday,
		dataAt,
		gate,
		online,
		playlists,
		snapshot,
		zone,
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
		passLevel: isAuthenticated ? snapshot.progression.seasonPassLevel : null,
		tradesWaiting,
	};
	const you = signedInPlayer
		? {
				image: online ? signedInPlayer.image : null,
				name: (signedInPlayer.name || "Mercenary").replace("Mercenary ", ""),
			}
		: null;
	// The page's own heading holds while the screen it opened on is shown.
	const pageHeading = tab === initialTab ? heading : undefined;
	const signedInOnline = hydrated && online && sessionUserId !== null;
	const notices = (
		<>
			{hydrated ? <PartyNotices party={party} /> : null}
			<NotificationCenter
				enabled={signedInOnline}
				lead={
					signedInOnline ? <Home.PostMatchQueue enabled variant="card" /> : null
				}
				party={party}
				playlists={playlists}
				trades={trades}
			/>
		</>
	);
	// The match bar, and on every screen but the lobby the queue bar too.
	// Its code comes once there is a match or a queue to show.
	const underWay =
		live !== null || queue.ticket !== null || Boolean(party.status?.queue);
	const statusBar = (show: "all" | "live") =>
		underWay ? (
			<Lazy.QueueStatusBar
				live={live}
				onBack={openHome}
				onOpenLive={openLive}
				party={party}
				playlists={playlists}
				queue={queue}
				show={show}
			/>
		) : null;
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
				onOpenHome={openHome}
				onOpenTab={openTab}
				player={signedInPlayer}
				snapshot={snapshot}
				tab={tab}
				tabCounts={tabCounts}
			/>

			<SystemMenuButton onOpen={openMenu} />

			{lobby ? (
				<div className="rn-stage" data-turn={turn}>
					<h1 className="sr-only">{pageHeading ?? "Renown lobby"}</h1>
					<div className="rn-stage__notices">
						{statusBar("live")}
						{notices}
					</div>
					{ready ? (
						<Home.LobbyView
							activityStatus={data.activityStatus}
							authenticated={isAuthenticated}
							connecting={connecting}
							entryChoice={entryChoice}
							gate={gate}
							initialPicker={initialPicker}
							live={live}
							onChooseEntry={setEntryChoice}
							onJoin={join}
							onOpenLive={openLive}
							onOpenTab={openTab}
							onSelectPlaylist={nav.setPlaylistId}
							party={party}
							playlists={playlists}
							record={portalRecord(recordReady, data)}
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
					{ready ? (
						<PortalScreen
							authenticated={isAuthenticated}
							inventory={inventory}
							live={live}
							missionPhoto={chosenMissionPhoto(
								playlists,
								nav.playlistId,
								entryChoice,
								party.status?.queue ?? null
							)}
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
							record={portalRecord(recordReady, data)}
							recordsLocation={nav.recordsAt(hydrated, recordsAddress)}
							snapshot={snapshot}
							steamId={steamId}
							store={{
								authenticated: isAuthenticated,
								gate,
								onBuySpell: spellShop.buySpell,
								ownedSpellItems: data.ownedSpellItems,
								snapshot,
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
			<ChatDock
				enabled={hydrated && online}
				party={party.status?.party ?? null}
				userId={sessionUserId}
			/>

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

			<TabMarks
				authenticated={isAuthenticated}
				here={lobby ? undefined : shownTabs.find((entry) => entry.id === tab)}
				player={signedInPlayer?.id ?? null}
				record={recordReady}
				snapshot={snapshot}
				tab={tab}
				watch={hydrated && online}
			/>
		</main>
	);
	// Every name's way to its profile, and the queue for the lobby's Play block.
	return (
		<ServerNow value={serverNow ?? null}>
			<RecordsNav.Provider value={nav.openRecords}>
				<LobbyQueueContext value={lobbyQueue}>{frame}</LobbyQueueContext>
			</RecordsNav.Provider>
		</ServerNow>
	);
}
