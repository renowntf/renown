"use client";

// The home screen: the lobby, the way a game's main menu stands you in the
// middle of it. Your merc and your party on the deck, in front of the lobby
// background you have equipped (lobby-art.ts), picked on the Loadout's Lobby
// backgrounds shelf (lobby-looks.tsx). Left: what waits for you today.
// Right: the order sheet with the one green button (Play, or Find a game and
// then the queue with its clock). It fills the screen and never scrolls; the
// two sides scroll inside themselves when they have to.

import type {
	ActivityServer,
	LiveMatch,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { useCallback, useRef, useState } from "react";

import { CommunityGoalCard } from "../community/community-goal-card";
import { useCommunityGoals } from "../community/use-community-goals";
import type { EnlistmentState } from "../enlistment";
import type { ActivityStatus } from "../playlist-data";
import { OrderSheet } from "../portal/order-sheet";
import {
	chosenEntry,
	clearedMissions,
	playState,
	queuedEntry,
} from "../portal/play-state";
import { EmptyState } from "../portal/shared";
import { partyLineup } from "../squad/lineup-data";
import type { PartyState } from "../use-party";
import * as Panels from "./lazy-panels";
import { findArt } from "./lobby-art";
import { LobbyBackdrop } from "./lobby-backdrop";
import { soloMerc } from "./lobby-data";
import { LobbyOrders } from "./lobby-orders";
import { LobbySquad } from "./lobby-squad";
import { OrderDock } from "./order-dock";
import { wayToExpeditions } from "./surge-lines";
import { useSurgeRemind } from "./surge-remind";
import { SurgeFlag, SurgeTicket } from "./surge-ticket";
import { TauntBar } from "./taunt-bar";
import { TodaySeason } from "./today-season";
import { useLobbyLook } from "./use-lobby-look";
import { useOrderDock } from "./use-order-dock";
import { useSurges } from "./use-surges";
import { useTauntShop } from "./use-taunt-shop";

import "../../styles/lobby.css";
import "../../styles/lobby-dust.css";
import "../../styles/lobby-sheet.css";
import "../../styles/lobby-dock.css";
import "../../styles/lobby-surge.css";
import "../../styles/lobby-surge-fit.css";
import "../../styles/lobby-today.css";
import "../../styles/lobby-taunts.css";
import "../../styles/lobby-low.css";
import "../../styles/lobby-notices.css";

export function LobbyView({
	activityStatus,
	authenticated,
	connecting,
	entryChoice,
	gate,
	initialPicker = false,
	live,
	now,
	onChooseEntry,
	onJoin,
	onOpenLive,
	onOpenTab,
	onSelectPlaylist,
	party,
	playlists,
	recordReady,
	selectedId,
	snapshot,
	you,
}: {
	activityStatus: ActivityStatus;
	authenticated: boolean;
	connecting: string | null;
	/** The mission picked in the picker; null shows the playlist's first. */
	entryChoice: string | null;
	gate: EnlistmentState;
	/** True when a Play address that picks a mission brought the player here:
	 * the mission picker opens over the lobby on arrival. */
	initialPicker?: boolean;
	live: LiveMatch | null;
	now: number;
	/** Picks a mission for the order sheet, from the mission picker. */
	onChooseEntry: (entryId: string) => void;
	onJoin: (server: ActivityServer) => void;
	/** Opens the live match page (/live) of the match you are in. */
	onOpenLive: () => void;
	onOpenTab: (tab: "contracts" | "inventory") => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	party: PartyState;
	playlists: readonly PlaylistState[];
	/** False until the record on screen is this visitor's own. */
	recordReady: boolean;
	selectedId: PlaylistId;
	snapshot: PortalSnapshot;
	/** The signed-in merc; null for a guest. */
	you: { image: string | null; name: string } | null;
}) {
	// On a narrow screen "Today" opens over the lobby instead of beside it, in
	// the bottom drawer on a phone (lobby-orders.tsx).
	const [ordersOpen, setOrdersOpen] = useState(false);
	const taunts = useTauntShop();
	// The live community goal, asked once for the Today list and the strip.
	const { goals, load } = useCommunityGoals();
	const goalFeed = { goals, load };
	// The mission picker: the mission board in a dialog over the lobby.
	const [pickerOpen, setPickerOpen] = useState(initialPicker);
	// On a phone the order sheet is a bar under the squad that opens in the
	// bottom drawer (order-dock.tsx); wider screens show the sheet as it is.
	const dock = useOrderDock();
	// The picker takes the place of an open sheet, and the focus with it. On
	// a narrow screen it also closes "Today", which would stand over it.
	const setDockOpen = dock.setOpen;
	const openPicker = useCallback(() => {
		setDockOpen(false);
		setOrdersOpen(false);
		setPickerOpen(true);
	}, [setDockOpen]);
	const look = useLobbyLook();
	// The Double XP Rush or Overcharge Storm on every server, on now or next:
	// a ticket on the order sheet, and a flag on a phone's closed bar.
	const surges = useSurges();
	const remind = useSurgeRemind(authenticated && surges !== null);
	const lobbyRef = useRef<HTMLDivElement>(null);
	const selected =
		playlists.find((state) => state.playlist.id === selectedId) ?? playlists[0];
	if (!selected) {
		return (
			<div className="lb" data-testid="lobby">
				<EmptyState title="No playlists are running" />
			</div>
		);
	}
	const { closed, partyOn, queue, queueOpen } = playState(
		gate,
		activityStatus,
		party
	);
	// The mission picked in the mission picker, and the one the lobby shows:
	// a queue's own while it runs, so the sheet, the background and "Your
	// match is ready" name the same map (#86).
	const picked = chosenEntry(selected, entryChoice);
	const queued = queuedEntry(playlists, queue, entryChoice);
	const sheet = queued?.state ?? selected;
	const entry = queued?.entry ?? picked;
	const cleared = clearedMissions(
		authenticated,
		playlists,
		sheet,
		snapshot,
		party
	);
	// Your merc's key in the room: your Steam id in a party, else the solo
	// merc's (lobby-data.ts soloMerc).
	const soloKey = you ? "you" : "guest";
	const myKey = (partyOn ? party.status?.me.steamId : null) ?? soloKey;
	// Your merc's class, from the same mercs LobbySquad stands: a taunt of
	// one class shows and plays only on that class. Null hides nothing.
	const squad =
		partyOn && party.status ? partyLineup(party.status).mercs : [soloMerc(you)];
	const myClass = squad.find((merc) => merc.key === myKey)?.classId ?? null;
	// A Storm counts in Expeditions only: from another playlist's sheet its
	// ticket opens theirs, unless a queue or a match holds the sheet.
	const toExpeditions = wayToExpeditions(
		playlists.map((state) => state.playlist.id),
		selected.playlist.id,
		Boolean(queue || live),
		onSelectPlaylist
	);
	const shownSurges = closed ? null : surges;
	const art = findArt("lobby", look.lobby);

	return (
		<div
			className="lb"
			data-orders={ordersOpen}
			data-sheet={dock.open}
			data-testid="lobby"
			ref={lobbyRef}
		>
			{/* The background: the map the squad stands in. */}
			<LobbyBackdrop art={art} mapId={entry?.mapId} missionId={entry?.id} />
			<div aria-hidden="true" className="lb__dust">
				<i />
				<i />
				<i />
				<i />
				<i />
				<i />
				<i />
			</div>

			{/* On a phone the update stands on the lobby, above the squad; the
			 * Today list then leaves it out (styles/lobby-today.css). Under it,
			 * while one runs, the community goal. */}
			<div className="lb__strips">
				<TodaySeason strip />
				<CommunityGoalCard feed={goalFeed} place="strip" />
			</div>

			<LobbySquad party={partyOn ? party : null} you={you} />

			<button
				aria-expanded={ordersOpen}
				className="rn-btn rn-btn--sm lb__today"
				onClick={() => setOrdersOpen(true)}
				type="button"
			>
				Today
			</button>
			<TauntBar
				authenticated={authenticated}
				classId={myClass}
				mercKey={myKey}
				onOpenShop={taunts.openShop}
			/>
			<aside aria-label="Today" className="lb__side lb__side--orders">
				<LobbyOrders
					authenticated={authenticated}
					closed={closed}
					goals={goalFeed}
					live={live}
					onOpenChange={setOrdersOpen}
					onOpenLive={onOpenLive}
					onOpenTab={onOpenTab}
					onPickMissions={openPicker}
					open={ordersOpen}
					recordReady={recordReady}
					snapshot={snapshot}
				/>
			</aside>

			<OrderDock
				aotSide={entry ? entry.aotSide : null}
				dock={dock}
				flag={<SurgeFlag surges={shownSurges} />}
				list={entry ? sheet.playlist.label : null}
				mission={entry?.mapLabel ?? sheet.playlist.label}
				now={now}
				queue={queue}
			>
				<OrderSheet
					activityStatus={activityStatus}
					authenticated={authenticated}
					cleared={cleared}
					closed={closed}
					connecting={connecting}
					dockAction={dock.action}
					entry={entry}
					event={
						<SurgeTicket
							onOpenExpeditions={toExpeditions}
							remind={remind}
							surges={shownSurges}
						/>
					}
					gate={gate}
					key={`${sheet.playlist.id}:${entry?.id ?? ""}`}
					live={live}
					now={now}
					onChangeMission={openPicker}
					onJoin={onJoin}
					onOpenLive={onOpenLive}
					onSelectPlaylist={onSelectPlaylist}
					party={party}
					playlists={playlists}
					queueOpen={queueOpen}
					selected={sheet}
					snapshot={snapshot}
				/>
			</OrderDock>

			{partyOn ? <Panels.PartyPanels party={party} /> : null}
			{pickerOpen ? (
				<Panels.MissionPicker
					activity={snapshot.activity}
					authenticated={authenticated}
					chosen={picked}
					cleared={cleared}
					now={now}
					onChooseEntry={onChooseEntry}
					onClose={() => setPickerOpen(false)}
					onSelectPlaylist={onSelectPlaylist}
					party={partyOn ? party : null}
					playlists={playlists}
					queueOpen={!closed && queueOpen}
					selected={selected}
				/>
			) : null}
			{taunts.shown ? (
				<Panels.TauntShop
					authenticated={authenticated}
					classId={myClass}
					mercKey={myKey}
					onClose={taunts.close}
				/>
			) : null}
		</div>
	);
}
