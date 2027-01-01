"use client";

// The order sheet: the paper slip for the chosen mission, with the one green
// Play button, on the home lobby (lobby-view.tsx): the mission, its facts and
// Play. "All missions" opens the mission picker over the lobby. The surge
// event on every server (lobby/surge-ticket.tsx) is clipped over the button.
// On a phone the lobby's dock holds the action at its drawer's foot, so the
// action is drawn into a box the dock moves (dockAction).

import type {
	ActivityServer,
	LiveMatch,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	findWorkshopMap,
	rotationClearXp,
	workshopCredit,
	windowFit,
	workshopItemUrl,
} from "@renown/game-data";
import Image from "next/image";
import { type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";
import { Countdown, WithClock } from "../countdown";
import type { EnlistmentState } from "../enlistment";
import type { DockAction } from "../lobby/use-order-dock";
import { clearedBefore } from "../mission-progress";
import { partyMembers } from "../party-roster";
import { PlaySeed } from "../play-seed";
import {
	type ActivityStatus,
	COUNTDOWN_PREFIX,
	entryFacts,
	formatMultiplier,
	mapHeroImage,
	mercsOnPlaylist,
	missionHeading,
	partySize,
	windowModifiers,
} from "../playlist-data";
import type { PartyState } from "../use-party";
import { AotTags } from "./aot-tags";
import { ClearedBefore, ClearedStamp, ClearXp } from "./clear-marks";
import { EnlistAction } from "./enlist-action";
import { ExpeditionServers } from "./expedition-servers";
import { LiveMatchAction } from "./live-match-action";
import { ModeHelp } from "./mode-help";
import { ModifierTag } from "./modifier-tag";
import { PendingAction } from "./pending-action";
import { PlayAction } from "./play-action";
import { actionPending } from "./play-state";
import { QueueAction } from "./queue-action";
import { Breakable, Coin, Glyph } from "./shared";

export function OrderSheet({
	activityStatus,
	authenticated,
	cleared,
	closed,
	connecting,
	dockAction = null,
	entry,
	event = null,
	gate,
	live = null,
	onChangeMission,
	onJoin,
	onOpenLive,
	onSelectPlaylist,
	party,
	playlists,
	queueOpen,
	selected,
	snapshot,
}: {
	activityStatus: ActivityStatus;
	authenticated: boolean;
	/** The missions the signed-in player has cleared this round; a
	 * `MissionClears` (mission-progress.ts) also knows earlier rounds. */
	cleared: ReadonlySet<string>;
	/** True before the servers open: enlisting stands in for Play. */
	closed: boolean;
	connecting: string | null;
	/** On a phone, the box the lobby's dock moves between this sheet and its
	 * drawer's footer (lobby/use-order-dock.ts): the action is drawn there. */
	dockAction?: DockAction | null;
	entry: PlaylistEntry | null;
	/** The surge event's ticket (lobby/surge-ticket.tsx), over the button. */
	event?: ReactNode;
	gate: EnlistmentState;
	/** The match the merc is in now: it stands where Find a game was. */
	live?: LiveMatch | null;
	/** Opens the mission picker over the lobby, where the mission is picked. */
	onChangeMission?: () => void;
	onJoin: (server: ActivityServer) => void;
	/** Opens the live match page (/live). */
	onOpenLive?: () => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	party?: PartyState;
	playlists: readonly PlaylistState[];
	/** True when the party queue stands in for the direct Play. */
	queueOpen: boolean;
	selected: PlaylistState;
	snapshot: PortalSnapshot;
}) {
	const { current, playlist } = selected;
	const activity = snapshot.activity;
	// Until the browser has the live servers, the ones the server read for this
	// page (play-seed.tsx) are named, but nobody joins by them.
	const seed = useContext(PlaySeed);
	const asking = activityStatus === "loading" && activity.length === 0;
	const listed = asking ? (seed?.servers ?? null) : activity;
	const pending = actionPending(activityStatus, activity.length, party, gate);
	// Whether the merc cleared the mission this round is the party's to say.
	const clearsPending =
		activityStatus !== "offline" && party?.availability === "loading";
	// A community map names its authors and links to its Workshop page.
	const workshopMap = entry ? findWorkshopMap(entry.mapId) : undefined;
	const modifiers = windowModifiers(current.modifiers);
	const mercs = mercsOnPlaylist(listed ?? [], playlist.id);
	// Endless Expeditions have no clear.
	const clearable = authenticated
		? current.entries.filter((candidate) => candidate.mode !== "expedition")
		: [];
	const before = clearedBefore(cleared);
	const entryCleared = entry ? cleared.has(entry.id) : false;
	const entryBefore = entry ? before.has(entry.id) : false;
	const entryXp = entry ? rotationClearXp(entry) : 0;
	const heading = entry ? missionHeading(entry) : playlist.label;
	// In a match and not queued for the next one: the match's slip and the
	// way to its live page stand where Find a game was.
	const inMatch =
		live && onOpenLive && !party?.status?.queue && !closed ? live : null;
	// A party too big for this mission's team: said where its size is.
	const fit = party?.status
		? windowFit(selected, partyMembers(party.status).length)
		: null;
	const action = (
		<>
			{inMatch && onOpenLive ? (
				<WithClock>
					{(now) => (
						<LiveMatchAction
							match={inMatch}
							now={now}
							onOpenLive={onOpenLive}
						/>
					)}
				</WithClock>
			) : null}
			{!inMatch &&
				(party && queueOpen ? (
					<WithClock>
						{(now) => (
							<QueueAction
								now={now}
								onPickMissions={onChangeMission}
								party={party}
								playlists={playlists}
							/>
						)}
					</WithClock>
				) : pending ? (
					<PendingAction gate={gate} />
				) : closed ? (
					<EnlistAction authenticated={authenticated} gate={gate} />
				) : (
					<PlayAction
						activity={activity}
						activityStatus={activityStatus}
						connecting={connecting}
						onJoin={onJoin}
						onSelectPlaylist={onSelectPlaylist}
						playlists={playlists}
						selected={selected}
					/>
				))}
		</>
	);

	return (
		<div
			className="rn-paper is-compact pl-sheet"
			// Room for what is on its way (styles/lobby-low.css).
			data-loading={pending ? (gate.open ? "open" : "closed") : undefined}
			data-testid="order-sheet"
			id="lb-order-sheet"
			tabIndex={-1}
		>
			<span className="rn-stub" role="timer">
				{COUNTDOWN_PREFIX[playlist.id]}{" "}
				<b>
					<Countdown endsAt={current.endsAt} />
				</b>
			</span>
			<div className="pl-sheet__head">
				<Coin glyph={playlist.id} />
				<div className="pl-sheet__name">
					<h2>{playlist.label}</h2>
					<ModeHelp modifiers={current.modifiers} playlist={playlist} />
				</div>
			</div>

			<div className="pl-sheet__photo">
				{/* Not asked for from the page's head: the lobby's own picture
				    goes first (lobby-backdrop.tsx). React gives an eager <img> a
				    preload in the head, ahead of that picture, so a phone, where
				    this sheet starts shut, downloaded both. Lazy: a wide screen
				    shows the sheet at once and loads it at its first layout. */}
				<Image
					alt=""
					fill
					loading="lazy"
					sizes="(max-width: 1240px) 100vw, 420px"
					src={mapHeroImage(entry?.mapId)}
				/>
				{entry ? (
					<span className="pl-sheet__site">{entry.mapLabel}</span>
				) : null}
				{playlist.xpMultiplier > 1 ? (
					<span className="rn-seal">
						<span>
							{formatMultiplier(playlist.xpMultiplier)}
							<small>XP</small>
						</span>
					</span>
				) : null}
				{entryCleared ? (
					<ClearedStamp className="pl-clear--sheet" />
				) : entryBefore ? (
					<ClearedBefore className="cm-before--sheet" />
				) : null}
			</div>

			{mercs > 0 ? (
				<p className="pl-sheet__eyebrow">
					{mercs} merc{mercs === 1 ? "" : "s"} playing
				</p>
			) : null}
			{/* A map with no mission name of its own is named once, on the photo. */}
			{heading ? (
				<h3 className="pl-sheet__mission">
					<Breakable text={heading} />
				</h3>
			) : null}
			<AotTags className="pl-sheet__aot" side={entry?.aotSide} />
			<ul className="pl-sheet__facts">
				{entry && entry.mode !== "expedition" && clearsPending ? (
					// The line's room for a merc, blank until the round is known.
					<li aria-hidden="true" className="is-todo is-held pl-hold">
						<span className="cm-fact">
							Not cleared yet
							<ClearXp xp={entryXp} />
						</span>
					</li>
				) : entry && clearable.includes(entry) ? (
					<li
						className={entryCleared ? "is-cleared" : "is-todo"}
						data-testid="entry-cleared"
					>
						{entryCleared ? (
							<>
								<Glyph name="check" />
								Cleared this round
							</>
						) : (
							<span className="cm-fact">
								{entryBefore ? (
									<span>
										Cleared before
										<span className="cm-fact__more">
											, open again this round
										</span>
									</span>
								) : (
									"Not cleared yet"
								)}
								<ClearXp xp={entryXp} />
								{entryXp > 0 ? (
									<span className="sr-only">
										A clear pays {entryXp} XP, once each time it is in rotation.
									</span>
								) : null}
							</span>
						)}
					</li>
				) : null}
				{(entry ? entryFacts(entry) : []).map((fact) => (
					<li key={fact}>{fact}</li>
				))}
				{workshopMap ? (
					<li>
						<a
							href={workshopItemUrl(workshopMap.workshopId)}
							rel="noreferrer"
							target="_blank"
						>
							Steam Workshop map {workshopCredit(workshopMap.authors)}
						</a>
					</li>
				) : null}
				{fit && !fit.ok ? (
					<li className="is-shut" data-testid="party-too-big">
						{fit.reason}
					</li>
				) : (
					<li>{partySize(playlist, current.modifiers)}</li>
				)}
				<li>{playlist.durationLabel}</li>
			</ul>

			{modifiers.length > 0 ? (
				<ul aria-label="Modifiers this rotation" className="pl-mods">
					{modifiers.map((modifier) => (
						<li key={modifier.id}>
							<ModifierTag modifier={modifier} />
							{modifier.short}
						</li>
					))}
				</ul>
			) : null}

			{event}

			{/* A drop-in playlist (free-for-all Expeditions): its live servers,
			    each with Join now (expedition-servers.tsx). Not once the queue
			    holds slots on a server: its own Join Now is the one way in. */}
			{playlist.dropIn && !inMatch && !party?.status?.queue?.match ? (
				<ExpeditionServers
					activity={listed}
					asking={asking}
					joinPending={pending && !closed}
					onJoin={onJoin}
					party={party}
					selected={selected}
				/>
			) : null}

			{dockAction ? (
				<>
					{/* The action's box stands here while the phone's dock is shut. */}
					<div className="lb-hold" ref={dockAction.slot} />
					{createPortal(action, dockAction.host)}
				</>
			) : (
				action
			)}

			{/* With a queue, its Pick missions button opens the picker already. */}
			{onChangeMission && (inMatch || closed || !(party && queueOpen)) ? (
				<button
					className="rn-btn rn-btn--sm pl-sheet__board"
					onClick={onChangeMission}
					type="button"
				>
					All missions
				</button>
			) : null}
		</div>
	);
}
