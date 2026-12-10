"use client";

// The live board: what the home screen shows on top while the signed-in
// player is in a match. It follows the in-game Mann vs. Machine scoreboard:
// the wave, then the squad with class and numbers, then the player's own
// contracts and what the match has paid so far. Every number comes from the
// game server's report; nothing here is made up.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { findMapById } from "@renown/game-data";
import Image from "next/image";

import {
	DIFFICULTY_LABELS,
	mapHeroImage,
	windowModifiers,
} from "../playlist-data";
import { LIVE_LOST_AFTER_MS } from "../use-live-match";
import { RadarBoard } from "./live-board-radar";
import { bestStats, boardContracts, boardPlayers } from "./live-board-rules";
import { LiveSide } from "./live-board-side";
import { useMatchSounds } from "./live-board-sounds";
import { LiveSquad } from "./live-board-squad";
import { WaveTrack } from "./live-board-waves";
import { ServerPing } from "./region-ping";
import { Breakable, formatDuration } from "./shared";
import { useLiveRadar } from "./use-live-radar";

export function LiveBoard({
	match,
	now,
	onOpenContracts,
	playlists,
	snapshot,
}: {
	match: LiveMatch;
	now: number;
	onOpenContracts: () => void;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
}) {
	const lost = now - Date.parse(match.updatedAt) > LIVE_LOST_AFTER_MS;
	const age = Math.max(
		0,
		Math.round((now - Date.parse(match.updatedAt)) / 1000)
	);
	const elapsed = Math.max(
		0,
		Math.floor(
			((lost ? Date.parse(match.updatedAt) : now) -
				Date.parse(match.startedAt)) /
				1000
		)
	);
	const playlist = playlists.find(
		(state) => state.playlist.id === match.playlistId
	);
	const modifiers = playlist ? windowModifiers(playlist.current.modifiers) : [];
	const mapLabel = findMapById(match.mapId)?.label ?? match.mapId;
	const facts = [
		mapLabel,
		playlist?.playlist.label,
		match.difficulty
			? (DIFFICULTY_LABELS[match.difficulty] ?? match.difficulty)
			: null,
	].filter(Boolean);

	const players = boardPlayers(match);
	const radar = useLiveRadar(match.serverId, match.radar);
	const contracts = boardContracts(match, snapshot);
	const address = match.connectAddress;
	// Expeditions only: null in every other mode.
	const { extraction, haul } = match;
	const extractionLeft =
		extraction?.open && extraction.closesAt
			? Math.max(0, Math.ceil((Date.parse(extraction.closesAt) - now) / 1000))
			: 0;
	// A report is up to 5 seconds old, so the page closes the Teleporter by
	// its own clock.
	const extractionOpen = extractionLeft > 0 && !lost;
	useMatchSounds({
		extraction: extractionOpen,
		lost,
		paid: new Set(
			contracts.filter((row) => row.done).map((row) => row.contract.id)
		),
		phase: match.phase,
		wave: match.wave,
	});

	let lamp = "Live";
	if (lost) {
		lamp = "Signal lost";
	} else if (match.phase === "won") {
		lamp = "Mission clear";
	} else if (match.phase === "lost") {
		lamp = "Overrun";
	}

	return (
		<section
			aria-label="Your match"
			className={`lv ${lost ? "is-lost" : ""}`}
			data-phase={match.phase}
			data-testid="live-board"
		>
			<header className="lv-head">
				<div className="lv-head__photo">
					<Image
						alt=""
						fill
						priority
						sizes="(max-width: 760px) 100vw, 1560px"
						src={mapHeroImage(match.mapId)}
					/>
				</div>
				<div className="lv-head__title">
					<span className="lv-lamp">{lamp}</span>
					<h2>
						<Breakable text={match.missionTitle || mapLabel} />
					</h2>
					<ul>
						{facts.map((fact) => (
							<li key={fact}>{fact}</li>
						))}
						{modifiers.map((modifier) => (
							<li key={modifier.id} title={modifier.description}>
								<span className="rn-tag rn-tag--gold">{modifier.label}</span>
							</li>
						))}
					</ul>
				</div>
				<div className="rn-stub lv-clock">
					{/* An Expedition shows threat, never a shared wave count. */}
					<span>{typeof match.threat === "number" ? "Threat" : "Wave"}</span>
					<b>
						{typeof match.threat === "number" ? match.threat : match.wave}
						{match.waves ? <small>of {match.waves}</small> : null}
					</b>
					<span role="timer">{formatDuration(elapsed)}</span>
				</div>
			</header>

			<WaveTrack match={match} />

			<RadarBoard match={match} radar={radar} />

			<div className="lv-body">
				<LiveSquad
					address={address}
					best={bestStats(players)}
					maxPlayers={match.maxPlayers}
					players={players}
				/>
				<LiveSide
					contracts={contracts}
					ducksEarned={match.ducksEarned}
					extraction={extraction}
					extractionLeft={extractionOpen ? extractionLeft : 0}
					haul={haul}
					onOpenContracts={onOpenContracts}
					players={players}
					xpEarned={match.xpEarned}
				/>
			</div>

			<footer className="lv-foot">
				<p>
					<b>{match.serverLabel || match.serverId}</b>
					{address ? <span>{address}</span> : null}
					<ServerPing location={match.location} pingUrl={match.pingUrl} />
				</p>
				{lost ? (
					<p className="lv-foot__age" role="status">
						{`No report for ${formatDuration(age)}`}
					</p>
				) : null}
				{address ? (
					<a className="rn-btn rn-btn--sm" href={`steam://connect/${address}`}>
						Rejoin
					</a>
				) : null}
			</footer>
		</section>
	);
}
