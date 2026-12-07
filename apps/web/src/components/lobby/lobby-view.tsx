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
import { useEffect, useRef, useState } from "react";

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
import { TauntBar } from "./taunt-bar";
import { TauntShop } from "./taunt-shop";
import { useLobbyLook } from "./use-lobby-look";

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
	// The taunt shop: a panel over the left side, your merc beside it.
	// The Store's "Try it on" opens the lobby at /?taunts, with the panel up.
	const [tauntsOpen, setTauntsOpen] = useState(false);
	useEffect(() => {
		if (new URLSearchParams(window.location.search).has("taunts")) {
			window.history.replaceState(window.history.state, "", "/");
			setTauntsOpen(true);
		}
	}, []);
	// The mission picker: the mission board in a dialog over the lobby.
	const [pickerOpen, setPickerOpen] = useState(false);
	// On a phone the order sheet is a bar under the squad: the mission's
	// ticket and the one green button. The ticket opens the whole sheet over
	// the lineup, so the squad never moves (styles/lobby-dock.css).
	const [sheetOpen, setSheetOpen] = useState(false);
	useEffect(() => {
		if (!sheetOpen) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setSheetOpen(false);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [sheetOpen]);
	const openPicker = () => setPickerOpen(true);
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
	const { closed, partyOn, queueOpen } = playState(gate, activityStatus, party);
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
			data-sheet={sheetOpen}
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
				onOpenShop={() => setTauntsOpen(true)}
			/>
			<aside aria-label="Today" className="lb__side lb__side--orders">
				<LobbyOrders
					authenticated={authenticated}
					live={live}
					onClose={() => setOrdersOpen(false)}
					onOpenBoard={openPicker}
					onOpenPass={onOpenPass}
					onOpenTab={onOpenTab}
					snapshot={snapshot}
				/>
			</aside>

			{/* biome-ignore lint/a11y/noStaticElementInteractions: a tap on the dimmed lobby beside the open sheet closes it; the ticket button and Escape do the same */}
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it, see the effect above */}
			<aside
				aria-label="Orders"
				className="lb__side lb__side--deploy"
				onClick={(event) => {
					if (sheetOpen && event.target === event.currentTarget) {
						setSheetOpen(false);
					}
				}}
			>
				<button
					aria-controls="lb-order-sheet"
					aria-expanded={sheetOpen}
					className="lb-dock"
					data-testid="lobby-dock"
					onClick={() => setSheetOpen((open) => !open)}
					type="button"
				>
					<span aria-hidden="true" className="lb-dock__grip" />
					{entry ? (
						<span className="lb-dock__list">{selected.playlist.label}</span>
					) : null}
					<b className="lb-dock__mission">
						{entry?.mapLabel ?? selected.playlist.label}
					</b>
					<span className="lb-dock__more">
						<span>{sheetOpen ? "Close" : "Details"}</span>
						<svg aria-hidden="true" height="12" viewBox="0 0 16 12" width="16">
							<path
								d="M2 9.5 8 3l6 6.5"
								fill="none"
								stroke="currentColor"
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth="3"
							/>
						</svg>
					</span>
				</button>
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
			</aside>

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
			{tauntsOpen ? (
				<TauntShop
					authenticated={authenticated}
					classId={myClass}
					mercKey={myKey}
					onClose={() => setTauntsOpen(false)}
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
