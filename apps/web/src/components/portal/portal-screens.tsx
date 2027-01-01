"use client";

// The screen under each tab but the lobby (Play is the lobby itself, drawn by
// renown-portal.tsx): the season Pass, Loadout, Items, Records,
// Contracts, the holiday event, the Store and the live match. The portal (renown-portal.tsx)
// owns the data and hands each screen its part.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";

import { useAddressClosed } from "../board-gate";
import { WithClock, WithSlowClock } from "../countdown";
import type { PortalRecord } from "../record-state";
import type { PortalTab } from "../shell/shell-tabs";
import type { useTradeBoard } from "../use-trades";
import type { ItemsView, TokenInventory } from "./items-view";
import { RecordsNav } from "./records-parts";
import type { StoreView } from "./store-view";

import "./records-ahead";

// Each screen is its own chunk: the home lobby, the page most visitors open
// first (often on a phone), loads none of them. A screen opened from its
// own address is still drawn on the server, and its chunk comes with the
// page.
const AchievementsView = dynamic(() =>
	import("./achievements-view").then((m) => m.AchievementsView)
);
const MyClassesAndWeapons = dynamic(() =>
	import("./classes-and-weapons").then((m) => m.MyClassesAndWeapons)
);
const ContractsView = dynamic(() =>
	import("./contracts-view").then((m) => m.ContractsView)
);
const LazyItemsView = dynamic(() =>
	import("./items-view").then((m) => m.ItemsView)
);
const LiveScreen = dynamic(() =>
	import("./live-screen").then((m) => m.LiveScreen)
);
const LoadoutView = dynamic(() =>
	import("./loadout-view").then((m) => m.LoadoutView)
);
const MvmStatsScreen = dynamic(() =>
	import("./mvm-stats-screen").then((m) => m.MvmStatsScreen)
);
const MyShowcase = dynamic(() =>
	import("../showcase").then((m) => m.MyShowcase)
);
const MyProfileStats = dynamic(() =>
	import("../profile-hero/my-profile-stats").then((m) => m.MyProfileStats)
);
const RecordsView = dynamic(() =>
	import("./records-view").then((m) => m.RecordsView)
);
const SeasonEventView = dynamic(() =>
	import("./season-event-view").then((m) => m.SeasonEventView)
);
const SeasonPassSheet = dynamic(() =>
	import("./season-pass-sheet").then((m) => m.SeasonPassSheet)
);
const StatsBoards = dynamic(() =>
	import("./stats-leaderboards").then((m) => m.StatsBoards)
);
const LazyStoreView = dynamic(() =>
	import("./store-view").then((m) => m.StoreView)
);

type ItemsProps = ComponentProps<typeof ItemsView>;

interface PortalScreenProps {
	authenticated: boolean;
	inventory: TokenInventory;
	/** The match the signed-in player is in right now, if any. */
	live: LiveMatch | null;
	/** The photograph of the mission on the lobby's order sheet. */
	missionPhoto: string;
	onOpenContracts: () => void;
	onOpenPlay: () => void;
	onOpenRecords: (href: string) => void;
	onTradePage: ItemsProps["onPageChange"];
	onTradeTokens: ItemsProps["onTradeTokens"];
	playlists: readonly PlaylistState[];
	/** Whether the snapshot holds the visitor's own progress yet. */
	record: PortalRecord;
	/** The records screen on show: its path and query. */
	recordsLocation: string;
	snapshot: PortalSnapshot;
	steamId: string | null;
	store: Omit<ComponentProps<typeof StoreView>, "you">;
	tab: PortalTab;
	trades: ReturnType<typeof useTradeBoard>;
	you: { image: string | null; name: string };
}

/** The board page a tab stands at, or the home address for any other. */
function addressOf({ recordsLocation, tab }: PortalScreenProps): string {
	return tab === "records" ? recordsLocation : "/";
}

/** The screen under the open tab. A map's name on any of them opens its
 * profile in place, on the Records tab. A board page found closed after a
 * move inside the portal ends on the not-found page, as its address would
 * from the server (board-gate.tsx). */
export function PortalScreen(props: PortalScreenProps) {
	if (useAddressClosed(addressOf(props))) {
		notFound();
	}
	return (
		<RecordsNav.Provider value={props.onOpenRecords}>
			<TabScreen {...props} />
		</RecordsNav.Provider>
	);
}

function TabScreen({
	authenticated,
	inventory,
	live,
	missionPhoto,
	onOpenContracts,
	onOpenPlay,
	onOpenRecords,
	onTradePage,
	onTradeTokens,
	playlists,
	record,
	recordsLocation,
	snapshot,
	steamId,
	store,
	tab,
	trades,
	you,
}: PortalScreenProps) {
	// What was the Stats page: views of the Records hub now.
	const stats = {
		achievements: (
			<AchievementsView
				authenticated={authenticated}
				inventory={inventory}
				showcase={
					<>
						<MyProfileStats steamId={authenticated ? steamId : null} />
						<MyShowcase
							authenticated={authenticated}
							inventory={inventory}
							snapshot={snapshot}
						/>
					</>
				}
				snapshot={snapshot}
				steamId={steamId}
			/>
		),
		classes: <MyClassesAndWeapons authenticated={authenticated} />,
		leaderboards: (
			<StatsBoards
				mySteamId={authenticated ? steamId : null}
				snapshot={snapshot}
			/>
		),
		mvm: (
			<MvmStatsScreen
				authenticated={authenticated}
				season={snapshot.season}
				steamId={steamId}
			/>
		),
	};
	switch (tab) {
		case "pass":
			return (
				<SeasonPassSheet
					authenticated={authenticated}
					snapshot={snapshot}
					steamId={authenticated ? steamId : null}
				/>
			);
		case "loadout":
			return (
				<LoadoutView
					authenticated={authenticated}
					inventory={inventory}
					missionPhoto={missionPhoto}
					snapshot={snapshot}
					you={{ ...you, steamId }}
				/>
			);
		case "inventory":
			return (
				<LazyItemsView
					authenticated={authenticated}
					inventory={inventory}
					onPageChange={onTradePage}
					onTradeTokens={onTradeTokens}
					snapshot={snapshot}
					trades={trades}
					you={you}
				/>
			);
		case "records":
			return (
				<WithSlowClock>
					{(now) => (
						<RecordsView
							authenticated={authenticated}
							location={recordsLocation}
							mySteamId={steamId}
							now={now}
							onNavigate={onOpenRecords}
							season={snapshot.season}
							snapshot={snapshot}
							stats={stats}
						/>
					)}
				</WithSlowClock>
			);
		case "contracts":
			return (
				<ContractsView
					authenticated={authenticated}
					record={record}
					snapshot={snapshot}
				/>
			);
		case "season":
			return (
				<SeasonEventView
					authenticated={authenticated}
					record={record}
					snapshot={snapshot}
				/>
			);
		case "shop":
			return <LazyStoreView {...store} you={{ ...you, steamId }} />;
		case "live":
			return (
				<WithClock>
					{(now) => (
						<LiveScreen
							match={live}
							now={now}
							onOpenContracts={onOpenContracts}
							onOpenPlay={onOpenPlay}
							playlists={playlists}
							snapshot={snapshot}
						/>
					)}
				</WithClock>
			);
		default:
			return null;
	}
}
