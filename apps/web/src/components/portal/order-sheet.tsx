"use client";

// The order sheet: the paper slip for the chosen mission, with the one green
// Play button. The mission board (play-view.tsx) shows it whole. The home
// lobby (lobby-view.tsx) shows it compact: the mission, its facts and Play,
// without the notes that belong to the board.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	findWorkshopMap,
	isPlaylistId,
	rotationClearXp,
	timerTrackForPlaylist,
	workshopCredit,
	workshopItemUrl,
} from "@renown/game-data";
import Image from "next/image";

import type { EnlistmentState } from "../enlistment";
import { clearedBefore } from "../mission-progress";
import { partyMembers } from "../party-view";
import {
	type ActivityStatus,
	COUNTDOWN_PREFIX,
	DIFFICULTY_LABELS,
	entryFacts,
	formatCountdown,
	formatMultiplier,
	mapHeroImage,
	mercsOnPlaylist,
	partySize,
	windowModifiers,
} from "../playlist-data";
import { ShareBar } from "../share-bar";
import { boardHref, timerMissionId } from "../timer-view";
import type { PartyState } from "../use-party";
import { EnlistAction } from "./enlist-action";
import { ExpeditionServers } from "./expedition-servers";
import { ClearedBefore, ClearedStamp, ClearXp } from "./clear-marks";
import { PlayAction } from "./play-action";
import { QueueAction } from "./queue-action";
import { Breakable, Coin, Glyph } from "./shared";
import { StarTimes } from "./star-times";

export function OrderSheet({
	activityStatus,
	authenticated,
	cleared,
	closed,
	compact = false,
	connecting,
	entry,
	gate,
	now,
	onChangeMission,
	onJoin,
	onOpenRecords,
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
	/** The home lobby's sheet: the mission and Play, nothing else. */
	compact?: boolean;
	connecting: string | null;
	entry: PlaylistEntry | null;
	gate: EnlistmentState;
	now: number;
	/** The lobby's way to the mission board, where the mission is picked. */
	onChangeMission?: () => void;
	onJoin: (server: ActivityServer) => void;
	onOpenRecords?: (href: string) => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	party?: PartyState;
	playlists: readonly PlaylistState[];
	/** True when the party queue stands in for the direct Play. */
	queueOpen: boolean;
	selected: PlaylistState;
	snapshot: PortalSnapshot;
}) {
	const { current, next, playlist } = selected;
	const activity = snapshot.activity;
	// A community map names its authors and links to its Workshop page.
	const workshopMap = entry ? findWorkshopMap(entry.mapId) : undefined;
	const modifiers = windowModifiers(current.modifiers);
	const nextModifiers = windowModifiers(next.modifiers);
	const mercs = mercsOnPlaylist(activity, playlist.id);
	// A mission with an end is timed: link its records board.
	const timerTrack = timerTrackForPlaylist(playlist.id);
	const recordsBoard =
		entry?.mode === "rift" && entry.popfile && timerTrack
			? boardHref(timerMissionId(entry.popfile), timerTrack)
			: null;
	// Endless Expeditions have no clear.
	const clearable = authenticated
		? current.entries.filter((candidate) => candidate.mode !== "expedition")
		: [];
	const before = clearedBefore(cleared);
	const entryCleared = entry ? cleared.has(entry.id) : false;
	const entryBefore = entry ? before.has(entry.id) : false;
	const entryXp = entry ? rotationClearXp(entry) : 0;
	// The post for this playlist's public page, /play/<id>, from the sheet.
	const tagline = /[.!?]$/.test(playlist.tagline)
		? playlist.tagline
		: `${playlist.tagline}.`;
	const onNow = entry
		? entry.title === entry.mapLabel
			? ` On now: ${entry.title}.`
			: ` On now: ${entry.title} on ${entry.mapLabel}.`
		: "";
	const shareText = `${playlist.label} on Renown: ${tagline}${onNow} Co-op Mann vs. Machine for TF2. Bring your squad.`;
	// Star times: a finite mission the mercs defend (not Invasion, where they
	// are the robots), for the party's size or a full squad.
	const starTimesFor =
		entry && entry.mode === "rift" && playlist.objective !== "invasion"
			? entry
			: null;
	const squad = party?.status
		? partyMembers(party.status).length
		: Math.min(6, playlist.maxPlayers);

	return (
		<div
			className={`rn-paper pl-sheet ${compact ? "is-compact" : ""}`}
			data-testid="order-sheet"
			id={compact ? "lb-order-sheet" : undefined}
			tabIndex={compact ? -1 : undefined}
		>
			<span className="rn-stub" role="timer">
				{COUNTDOWN_PREFIX[playlist.id]}{" "}
				<b>{formatCountdown(Date.parse(current.endsAt) - now)}</b>
			</span>
			<div className="pl-sheet__head">
				<Coin glyph={playlist.id} />
				<div>
					<h2>{playlist.label}</h2>
				</div>
			</div>

			<div className="pl-sheet__photo">
				<Image
					alt=""
					fill
					priority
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
			<h3 className="pl-sheet__mission">
				<Breakable text={entry?.title ?? playlist.label} />
			</h3>
			<ul className="pl-sheet__facts">
				{entry && clearable.includes(entry) ? (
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
				<li>{partySize(playlist, current.modifiers)}</li>
				<li>{playlist.durationLabel}</li>
				{recordsBoard && onOpenRecords ? (
					<li>
						<a
							href={recordsBoard}
							onClick={(event) => {
								event.preventDefault();
								onOpenRecords(recordsBoard);
							}}
						>
							Records
						</a>
					</li>
				) : null}
			</ul>

			{modifiers.length > 0 ? (
				<ul aria-label="Modifiers this rotation" className="pl-mods">
					{modifiers.map((modifier) => (
						<li key={modifier.id}>
							<span className="rn-tag">{modifier.label}</span>
							{modifier.short}
						</li>
					))}
				</ul>
			) : null}

			{/* A drop-in playlist (free-for-all Expeditions): its live servers,
			    each with Join now (expedition-servers.tsx). */}
			{playlist.dropIn ? (
				<ExpeditionServers
					activity={activity}
					onJoin={onJoin}
					party={party}
					selected={selected}
				/>
			) : null}

			{closed ? (
				<EnlistAction authenticated={authenticated} gate={gate} />
			) : party && queueOpen ? (
				<QueueAction
					now={now}
					onPickMissions={onChangeMission}
					party={party}
					playlists={playlists}
				/>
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
			)}

			{/* With a queue, its Pick missions button opens the board already. */}
			{onChangeMission && (closed || !(party && queueOpen)) ? (
				<button
					className="rn-btn rn-btn--sm pl-sheet__board"
					onClick={onChangeMission}
					type="button"
				>
					All missions
				</button>
			) : null}

			{starTimesFor && !compact ? (
				<StarTimes
					defaultSquad={squad}
					entry={starTimesFor}
					key={starTimesFor.id}
					maxSquad={playlist.maxPlayers}
				/>
			) : null}

			{isPlaylistId(playlist.id) && !compact ? (
				<ShareBar
					className="sh-spot--sheet"
					compact
					path={`/play/${playlist.id}`}
					text={shareText}
					title={`${playlist.label} on Renown`}
				/>
			) : null}

			{compact ? null : (
				<div className="pl-next">
					<p>
						<span>Up next</span>
						<b>in {formatCountdown(Date.parse(next.startsAt) - now)}</b>
					</p>
					<ul>
						{next.entries.map((candidate) => (
							<li
								className={
									// The next window is a new round: any clear is from before.
									cleared.has(candidate.id) || before.has(candidate.id)
										? "is-before"
										: ""
								}
								key={candidate.id}
							>
								<b>
									{cleared.has(candidate.id) || before.has(candidate.id) ? (
										<span
											className="pl-next__done"
											title="Cleared before: it pays its clear XP again"
										>
											<Glyph name="check" />
											<span className="sr-only">Cleared before: </span>
										</span>
									) : null}
									<Breakable text={candidate.title} />
								</b>
								<span>
									{candidate.mapLabel}
									{candidate.difficulty
										? ` · ${DIFFICULTY_LABELS[candidate.difficulty] ?? candidate.difficulty}`
										: ""}
								</span>
							</li>
						))}
					</ul>
					{nextModifiers.length > 0 ? (
						<div className="pl-next__mods">
							{nextModifiers.map((modifier) => (
								<span
									className="rn-tag"
									key={modifier.id}
									title={modifier.description}
								>
									{modifier.label}
								</span>
							))}
						</div>
					) : null}
				</div>
			)}
		</div>
	);
}
