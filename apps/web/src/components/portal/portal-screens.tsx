"use client";

// The screen under each tab but the lobby: the mission board, Loadout, Items,
// Stats, Records, Contracts, the holiday event and the Store. The portal (renown-portal.tsx)
// owns the data and hands each screen its part.

import type { PortalSnapshot } from "@renown/game-data";
import type { ComponentProps } from "react";

import { mapHeroImage } from "../playlist-data";
import type { PortalTab } from "../shell/shell-tabs";
import { MyShowcase } from "../showcase";
import type { useTradeBoard } from "../use-trades";
import { AchievementsView } from "./achievements-view";
import { MyClassesAndWeapons } from "./classes-and-weapons";
import { ContractsView } from "./contracts-view";
import { ItemsView, type TokenInventory } from "./items-view";
import { LoadoutView } from "./loadout-view";
import { chosenEntry } from "./play-state";
import { PlayView } from "./play-view";
import { RecordsNav } from "./records-parts";
import { RecordsView } from "./records-view";
import { SeasonEventView } from "./season-event-view";
import { StatsView } from "./stats-view";
import { StoreView } from "./store-view";

type ItemsProps = ComponentProps<typeof ItemsView>;

/** The photograph of the mission on the order sheet, as the lobby shows it. */
function missionPhotoOf(play: ComponentProps<typeof PlayView>): string {
	const selected =
		play.playlists.find((state) => state.playlist.id === play.selectedId) ??
		play.playlists[0];
	const entry = selected ? chosenEntry(selected, play.entryChoice) : null;
	return mapHeroImage(entry?.mapId);
}

interface PortalScreenProps {
	authenticated: boolean;
	inventory: TokenInventory;
	now: number;
	onOpenRecords: (href: string) => void;
	onTradePage: ItemsProps["onPageChange"];
	onTradeTokens: ItemsProps["onTradeTokens"];
	/** The mission board's part; the lobby gets the same. */
	play: ComponentProps<typeof PlayView>;
	/** The records screen on show: its path and query. */
	recordsLocation: string;
	snapshot: PortalSnapshot;
	steamId: string | null;
	store: Omit<ComponentProps<typeof StoreView>, "you">;
	tab: PortalTab;
	trades: ReturnType<typeof useTradeBoard>;
	you: { image: string | null; name: string };
}

/** The screen under the open tab. A map's name on any of them opens its
 * profile in place, on the Records tab. */
export function PortalScreen(props: PortalScreenProps) {
	return (
		<RecordsNav.Provider value={props.onOpenRecords}>
			<TabScreen {...props} />
		</RecordsNav.Provider>
	);
}

function TabScreen({
	authenticated,
	inventory,
	now,
	onOpenRecords,
	onTradePage,
	onTradeTokens,
	play,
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
		case "portal":
			return <PlayView {...play} />;
		case "loadout":
			return (
				<LoadoutView
					authenticated={authenticated}
					inventory={inventory}
					missionPhoto={missionPhotoOf(play)}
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
					classes={<MyClassesAndWeapons authenticated={authenticated} />}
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
