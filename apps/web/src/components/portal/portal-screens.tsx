"use client";

// The screen under each tab but the lobby (Play is the lobby itself, drawn by
// renown-portal.tsx): the season Pass, Loadout, Items, Stats, Records,
// Contracts, the holiday event and the Store. The portal (renown-portal.tsx)
// owns the data and hands each screen its part.

import type { PortalSnapshot } from "@renown/game-data";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";

import { useAddressClosed } from "../board-gate";
import type { PortalTab } from "../shell/shell-tabs";
import { MyShowcase } from "../showcase";
import type { useTradeBoard } from "../use-trades";
import { AchievementsView } from "./achievements-view";
import { MyClassesAndWeapons } from "./classes-and-weapons";
import { ContractsView } from "./contracts-view";
import { ItemsView, type TokenInventory } from "./items-view";
import { LoadoutView } from "./loadout-view";
import { MvmStatsScreen } from "./mvm-stats-screen";
import { TAB_ROUTES } from "./portal-routes";
import { RecordsNav } from "./records-parts";
import { RecordsView } from "./records-view";
import { SeasonEventView } from "./season-event-view";
import { SeasonPassSheet } from "./season-pass-sheet";
import { StatsBoards } from "./stats-leaderboards";
import { StatsView } from "./stats-view";
import { StoreView } from "./store-view";

type ItemsProps = ComponentProps<typeof ItemsView>;

interface PortalScreenProps {
	authenticated: boolean;
	inventory: TokenInventory;
	/** The photograph of the mission on the lobby's order sheet. */
	missionPhoto: string;
	now: number;
	onOpenRecords: (href: string) => void;
	onTradePage: ItemsProps["onPageChange"];
	onTradeTokens: ItemsProps["onTradeTokens"];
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
	if (tab === "stats") {
		return TAB_ROUTES.stats;
	}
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
	missionPhoto,
	now,
	onOpenRecords,
	onTradePage,
	onTradeTokens,
	recordsLocation,
	snapshot,
	steamId,
	store,
	tab,
	trades,
	you,
}: PortalScreenProps) {
	const records = (location: string) => (
		<RecordsView
			authenticated={authenticated}
			location={location}
			mySteamId={steamId}
			now={now}
			onNavigate={onOpenRecords}
			season={snapshot.season}
		/>
	);
	switch (tab) {
		case "pass":
			return (
				<SeasonPassSheet authenticated={authenticated} snapshot={snapshot} />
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
				<ItemsView
					authenticated={authenticated}
					inventory={inventory}
					onPageChange={onTradePage}
					onTradeTokens={onTradeTokens}
					snapshot={snapshot}
					trades={trades}
					you={you}
				/>
			);
		case "stats":
			return (
				<StatsView
					achievements={
						<AchievementsView
							authenticated={authenticated}
							inventory={inventory}
							showcase={
								<MyShowcase
									authenticated={authenticated}
									inventory={inventory}
									snapshot={snapshot}
								/>
							}
							snapshot={snapshot}
							steamId={steamId}
						/>
					}
					authenticated={authenticated}
					boards={<StatsBoards snapshot={snapshot} />}
					classes={<MyClassesAndWeapons authenticated={authenticated} />}
					mvm={
						<MvmStatsScreen
							authenticated={authenticated}
							season={snapshot.season}
							steamId={steamId}
						/>
					}
					snapshot={snapshot}
				/>
			);
		case "records":
			return records(recordsLocation);
		case "contracts":
			return (
				<ContractsView authenticated={authenticated} snapshot={snapshot} />
			);
		case "season":
			return (
				<SeasonEventView authenticated={authenticated} snapshot={snapshot} />
			);
		case "shop":
			return <StoreView {...store} you={{ ...you, steamId }} />;
		default:
			return null;
	}
}
