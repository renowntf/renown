"use client";

// The home screen: the lobby, the way a game's main menu stands you in the
// middle of it. Your merc and your party on the deck, in front of the lobby
// background you have equipped (lobby-art.ts). Left: what waits for you today. Right: the order
// sheet with the one green button (Play, or Find a game and then the queue
// with its clock). It fills the screen and never scrolls; the two sides
// scroll inside themselves when they have to.

import type {
	ActivityServer,
	LiveMatch,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import Image from "next/image";
import { useRef, useState } from "react";

import { CommunityGoalCard } from "../community/community-goal-card";
import { useCommunityGoals } from "../community/use-community-goals";
import type { EnlistmentState } from "../enlistment";
import { type ActivityStatus, mapHeroImage } from "../playlist-data";
import { MissionPicker } from "../portal/mission-picker";
import { OrderSheet } from "../portal/order-sheet";
import { PartyPanels } from "../portal/party-panels";
import { chosenEntry, clearedMissions, playState } from "../portal/play-state";
import { EmptyState } from "../portal/shared";
import { partyLineup } from "../squad/lineup-data";
import type { PartyState } from "../use-party";
import { artImage, findArt } from "./lobby-art";
import { soloMerc } from "./lobby-data";
import { LobbyLooks } from "./lobby-looks";
import { LobbyOrders } from "./lobby-orders";
import { LobbySquad } from "./lobby-squad";
import { MapBackdrop } from "./map-backdrop";
import { OrderDock } from "./order-dock";
import { TauntBar } from "./taunt-bar";
import { TauntShop } from "./taunt-shop";
import { TodaySeason } from "./today-season";
import { useLobbyLook } from "./use-lobby-look";
import { useOrderDock } from "./use-order-dock";
import { useTauntShop } from "./use-taunt-shop";

import "../../styles/lobby.css";
import "../../styles/lobby-sheet.css";
import "../../styles/lobby-dock.css";
import "../../styles/lobby-today.css";
import "../../styles/lobby-looks.css";
import "../../styles/lobby-taunts.css";

export function LobbyView({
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
	onOpenTab,
	onSelectPlaylist,
	party,
	playlists,
	selectedId,
	snapshot,
	you,
}: {
	activityStatus: ActivityStatus;
	authenticated: boolean;
	connecting: string | null;
	/** The mission picked on the board; null shows the playlist's first. */
	entryChoice: string | null;
	gate: EnlistmentState;
	live: LiveMatch | null;
	now: number;
	/** Picks a mission for the order sheet, from the mission picker. */
	onChooseEntry: (entryId: string) => void;
	onJoin: (server: ActivityServer) => void;
	onOpenPass: () => void;
	onOpenTab: (tab: "contracts" | "inventory") => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	party: PartyState;
	playlists: readonly PlaylistState[];
	selectedId: PlaylistId;
	snapshot: PortalSnapshot;
	/** The signed-in merc; null for a guest. */
	you: { image: string | null; name: string } | null;
}) {
	// On a narrow screen "Today" opens over the lobby instead of beside it.
	const [ordersOpen, setOrdersOpen] = useState(false);
	const [looksOpen, setLooksOpen] = useState(false);
	const taunts = useTauntShop();
	// The live community goal, asked once for the Today list and the strip.
	const { goals, load } = useCommunityGoals();
	const goalFeed = { goals, load };
	// The mission picker: the mission board in a dialog over the lobby.
	const [pickerOpen, setPickerOpen] = useState(false);
	// On a phone the order sheet is a bar under the squad that opens over the
	// lineup (order-dock.tsx); wider screens show the sheet as it is.
	const dock = useOrderDock();
	// The picker takes the place of an open sheet, and the focus with it.
	const openPicker = () => {
		dock.close(false);
		setPickerOpen(true);
	};
	const look = useLobbyLook();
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
	const entry = chosenEntry(selected, entryChoice);
	const cleared = clearedMissions(
		authenticated,
		playlists,
		selected,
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
	const missionPhoto = mapHeroImage(entry?.mapId);
	const art = findArt("lobby", look.lobby);
	const backdrop = artImage(art, missionPhoto);

	return (
		<div
			className="lb"
			data-orders={ordersOpen}
			data-sheet={dock.open}
			data-testid="lobby"
			ref={lobbyRef}
		>
			{/* The background: the map the squad stands in. */}
			<div
				aria-hidden="true"
				className="lb__backdrop"
				data-origin={art.origin}
				key={backdrop}
			>
				<Image
					alt=""
					fill
					priority
					sizes="100vw"
					src={backdrop}
					style={{ objectPosition: art.focus }}
				/>
				{/* "Mission Site" follows the mission: its real map, live in 3D. */}
				{art.image ? null : (
					<MapBackdrop mapId={entry?.mapId} missionId={entry?.id} />
				)}
			</div>
			<div aria-hidden="true" className="lb__dust" />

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
			<button
				className="rn-btn rn-btn--sm lb__looks"
				onClick={() => setLooksOpen(true)}
				title={`Lobby background: ${art.name}`}
				type="button"
			>
				Background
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
					goals={goalFeed}
					live={live}
					onClose={() => setOrdersOpen(false)}
					onOpenBoard={openPicker}
					onOpenPass={onOpenPass}
					onOpenTab={onOpenTab}
					snapshot={snapshot}
				/>
			</aside>

			<OrderDock
				dock={dock}
				list={entry ? selected.playlist.label : null}
				mission={entry?.mapLabel ?? selected.playlist.label}
				now={now}
				queue={queue}
			>
				<OrderSheet
					activityStatus={activityStatus}
					authenticated={authenticated}
					cleared={cleared}
					closed={closed}
					compact
					connecting={connecting}
					entry={entry}
					gate={gate}
					key={`${selected.playlist.id}:${entry?.id ?? ""}`}
					now={now}
					onChangeMission={openPicker}
					onJoin={onJoin}
					onSelectPlaylist={onSelectPlaylist}
					party={party}
					playlists={playlists}
					queueOpen={queueOpen}
					selected={selected}
					snapshot={snapshot}
				/>
			</OrderDock>

			{partyOn ? <PartyPanels party={party} /> : null}
			{pickerOpen ? (
				<MissionPicker
					activity={snapshot.activity}
					authenticated={authenticated}
					chosen={entry}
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
				<TauntShop
					authenticated={authenticated}
					classId={myClass}
					mercKey={myKey}
					onClose={taunts.close}
				/>
			) : null}
			{looksOpen ? (
				<LobbyLooks
					missionPhoto={missionPhoto}
					onClose={() => setLooksOpen(false)}
				/>
			) : null}
		</div>
	);
}
