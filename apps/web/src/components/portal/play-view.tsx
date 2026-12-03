"use client";

// The mission board, a step in from the home lobby (lobby-view.tsx), where
// the party stands and today's notices are. Left: the field map and every
// mission of every playlist that is on now. Right: the order sheet for the
// chosen mission (order-sheet.tsx), with the one green Play button. Under
// them: your record, contracts, the top mercs and the store shelf. PLAY only
// ever joins a server the API reports.

import type {
	ActivityServer,
	LiveMatch,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect } from "react";

import { boardRows, playlistOfEntry } from "../board-view";
import type { EnlistmentState } from "../enlistment";
import { type ActivityStatus, mapHeroImage } from "../playlist-data";
import { useHonors } from "../use-honors";
import type { PartyState } from "../use-party";
import { XpromoCard } from "../xpromo";
import { BoardContracts } from "./board-contracts";
import { boardPicks, PickBar } from "./board-picks";
import { FieldMap } from "./field-map";
import { HeldTitles, HonorsBoard } from "./honors";
import { LiveBoard } from "./live-board";
import { MissionBoard } from "./mission-board";
import { OrderSheet } from "./order-sheet";
import { PartyPanels } from "./party-panels";
import { chosenEntry, clearedMissions, playState } from "./play-state";
import { PlayEntryFacts } from "./play-view-facts";
import { ServiceRecord } from "./service-record";
import { EmptyState, formatNumber, Rule, shopArt } from "./shared";

type OpenTab = (tab: "contracts" | "inventory" | "shop" | "stats") => void;

export function PlayView({
	activityStatus,
	authenticated,
	connecting,
	entryChoice,
	gate,
	live,
	now,
	onChooseEntry,
	onJoin,
	onOpenPass,
	onOpenRecords,
	onOpenTab,
	onSelectPlaylist,
	party,
	playlists,
	selectedId,
	snapshot,
}: {
	activityStatus: ActivityStatus;
	authenticated: boolean;
	connecting: string | null;
	/** The mission picked on the board or the map; the lobby shows it too. */
	entryChoice: string | null;
	/** Whether this visitor may play yet, and their place on the list. */
	gate: EnlistmentState;
	/** The match the signed-in player is in right now, if any. */
	live: LiveMatch | null;
	now: number;
	onChooseEntry: (entryId: string) => void;
	onJoin: (server: ActivityServer) => void;
	onOpenPass: () => void;
	/** Opens a records screen, such as the board of a timed mission. */
	onOpenRecords?: (href: string) => void;
	onOpenTab: OpenTab;
	onSelectPlaylist: (id: PlaylistId) => void;
	/** The party and the mission queue; shown once the API has them. */
	party?: PartyState;
	playlists: readonly PlaylistState[];
	selectedId: PlaylistId;
	snapshot: PortalSnapshot;
}) {
	// With Steam and a party API, the queue stands in for the direct Play.
	// Enlisting stands in for both until the API says this visitor may play.
	const { closed, partyOn, queueOpen } = playState(gate, activityStatus, party);
	const selected =
		playlists.find((state) => state.playlist.id === selectedId) ?? playlists[0];
	useEffect(() => {
		if (!selected) {
			return;
		}
		for (const entry of selected.current.entries) {
			const image = new window.Image();
			image.src = mapHeroImage(entry.mapId);
		}
	}, [selected]);
	const honors = useHonors();
	if (!selected) {
		return (
			<div className="rn-view" data-testid="playlist-picker">
				<EmptyState title="No playlists are running" />
			</div>
		);
	}
	const activity = snapshot.activity;
	const { playlist } = selected;
	const entry = chosenEntry(selected, entryChoice);
	const cleared = clearedMissions(
		authenticated,
		playlists,
		selected,
		snapshot,
		party
	);
	const rows = boardRows(playlists, activity, cleared);
	/** Picks a mission from the board or the map, whichever playlist it is on. */
	function choose(entryId: string) {
		const owner = playlistOfEntry(playlists, entryId);
		if (owner && owner !== playlist.id) {
			onSelectPlaylist(owner);
		}
		onChooseEntry(entryId);
		// With one column the order sheet is further down the page: go to it.
		if (window.matchMedia("(max-width: 1240px)").matches) {
			window.requestAnimationFrame(() => {
				document
					.getElementById("play-order")
					?.scrollIntoView({ behavior: "smooth", block: "start" });
			});
		}
	}
	// With a queue, the board is the mission picker: the leader ticks the
	// stamps the party queues for, the other members suggest (board-picks.tsx).
	const picks =
		party?.status && !closed && queueOpen ? boardPicks(party, playlists) : null;
	const topMercs = snapshot.leaderboards.season.slice(0, 5);
	const offers = snapshot.shopItems
		.filter((item) => item.kind !== "subscription")
		.slice(0, 3);

	return (
		<div className="rn-view" data-testid="playlist-picker">
			{live ? (
				<LiveBoard
					match={live}
					now={now}
					onOpenContracts={() => onOpenTab("contracts")}
					playlists={playlists}
					snapshot={snapshot}
				/>
			) : null}

			{/* The friends list, when it is open. */}
			{party && partyOn ? <PartyPanels party={party} /> : null}

			<section aria-label="Field map and orders" className="pl-table">
				<div className="pl-field">
					<FieldMap
						activity={activity}
						chosen={entry}
						cleared={cleared}
						onChoose={choose}
						playlists={playlists}
						selected={selected}
					/>

					<MissionBoard
						chosenId={entry?.id ?? null}
						now={now}
						onChoose={choose}
						picks={picks}
						rows={rows}
						signedIn={authenticated}
					>
						{party && picks ? (
							<PickBar party={party} picks={picks} playlists={playlists} />
						) : null}
					</MissionBoard>

					<PlayEntryFacts
						authenticated={authenticated}
						entry={entry}
						playlist={playlist}
						snapshot={snapshot}
					/>
				</div>

				<aside aria-label="Orders" className="pl-order" id="play-order">
					<OrderSheet
						activityStatus={activityStatus}
						authenticated={authenticated}
						cleared={cleared}
						closed={closed}
						connecting={connecting}
						entry={entry}
						gate={gate}
						key={`${playlist.id}:${entry?.id ?? ""}`}
						now={now}
						onJoin={onJoin}
						onOpenRecords={onOpenRecords}
						onSelectPlaylist={onSelectPlaylist}
						party={party}
						playlists={playlists}
						queueOpen={queueOpen}
						selected={selected}
						snapshot={snapshot}
					/>
				</aside>
			</section>

			<section className="pl-board">
				<div>
					<Rule note={snapshot.season.label}>Service record</Rule>
					<ServiceRecord
						authenticated={authenticated}
						closed={closed}
						onOpenPass={onOpenPass}
						snapshot={snapshot}
					/>
				</div>
				<div>
					<Rule note={authenticated ? undefined : "Sign in to track"}>
						Contracts
					</Rule>
					<BoardContracts
						authenticated={authenticated}
						live={live}
						snapshot={snapshot}
					/>
					<button
						className="rn-btn rn-btn--sm pl-more"
						onClick={() => onOpenTab("contracts")}
						type="button"
					>
						All contracts
					</button>
				</div>
				<div>
					<Rule>Top mercs</Rule>
					{topMercs.length > 0 ? (
						<ol className="rn-rows">
							{topMercs.map((merc) => (
								<li className="rn-row" key={`${merc.rank}-${merc.displayName}`}>
									<span className="rn-row__pos" data-rank={merc.rank}>
										{merc.rank}
									</span>
									<span className="rn-row__name">
										{merc.displayName}
										<HeldTitles
											compact
											honors={honors}
											steamId={merc.steamId}
										/>
									</span>
									<span className="rn-row__value">
										{formatNumber(merc.value)}
										<small>{merc.unit}</small>
									</span>
								</li>
							))}
						</ol>
					) : (
						<EmptyState title="No names on the board yet" />
					)}
					<button
						className="rn-btn rn-btn--sm pl-more"
						onClick={() => onOpenTab("stats")}
						type="button"
					>
						All leaderboards
					</button>
				</div>
			</section>

			<HonorsBoard
				honors={honors}
				mySteamId={party?.status?.me.steamId ?? null}
				now={now}
			/>

			{offers.length > 0 ? (
				<section>
					<Rule>Mann Co. store</Rule>
					<div className="pl-shelf">
						{offers.map((item) => {
							const art = shopArt(item);
							return (
								<button
									className="rn-paper rn-offer"
									key={item.id}
									onClick={() => onOpenTab("shop")}
									type="button"
								>
									<span className="rn-offer__art">
										{art ? (
											<Image
												alt=""
												height={120}
												src={art}
												unoptimized
												width={120}
											/>
										) : null}
									</span>
									<span className="rn-offer__name">
										{item.name}
										<small>{item.badge}</small>
									</span>
									<span className="rn-offer__stub">
										<b>{item.price}</b>
									</span>
								</button>
							);
						})}
					</div>
				</section>
			) : null}

			{/* Alchemy, quietly, under everything else on Play. */}
			<XpromoCard surface="renown-play-card" />
		</div>
	);
}
