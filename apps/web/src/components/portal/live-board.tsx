"use client";

// The live board: the live match page (/live) while the signed-in player is
// in a match, and the public watch page (/live/<serverId>, `watching`) for
// anybody else. It reads like a spectator's screen: the map fills the
// window, and beside it the mission, the wave, the robots left (or, between
// waves, the countdown and who is ready) and the team with their health
// (styles/live/stage.css). Under it the squad's numbers as on the in-game
// Mann vs. Machine scoreboard, then (your own match only) your contracts
// and what the match has paid so far. The
// public board shows nothing that is one player's own, and its radar streams
// in real time. Every number comes from the game server's
// report; nothing here is made up.

import type {
	LiveMatch,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	aotMissionSide,
	findMapById,
	isEndlessSurvival,
	liveMatchNow,
	watchMatchPath,
} from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";

import { GameLink } from "../game-link";
import {
	DIFFICULTY_LABELS,
	mapHeroImage,
	windowModifiers,
} from "../playlist-data";
import { boardSeconds, LIVE_LOST_AFTER_MS } from "../use-live-match";
import { AotTags } from "./aot-tags";
import { hasRadarMap, RadarBoard } from "./live-board-radar";
import {
	bestStats,
	boardContracts,
	boardPlayers,
	boardTitle,
} from "./live-board-rules";
import { LiveSide } from "./live-board-side";
import { useMatchSounds } from "./live-board-sounds";
import { LiveSquad } from "./live-board-squad";
import { WaveTrack } from "./live-board-waves";
import { ModifierTag } from "./modifier-tag";
import { ServerPing } from "./region-ping";
import { Breakable, formatDuration } from "./shared";
import { useLiveRadar } from "./use-live-radar";

/** Copies the public watch link of a match, for a friend. */
function copyWatchLink(serverId: string) {
	const url = new URL(watchMatchPath(serverId), window.location.origin).href;
	navigator.clipboard
		.writeText(url)
		.then(() => toast.success("Watch link copied"))
		.catch(() => toast.error(`Copy failed. The link is ${url}`));
}

export function LiveBoard({
	match,
	now: deviceNow,
	onOpenContracts,
	playlists,
	snapshot,
	watching = false,
}: {
	match: LiveMatch;
	now: number;
	onOpenContracts: () => void;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
	/** The public watch page: somebody else's match in real time. */
	watching?: boolean;
}) {
	const now = liveMatchNow(match, deviceNow);
	const lost = now - Date.parse(match.updatedAt) > LIVE_LOST_AFTER_MS;
	const age = Math.max(
		0,
		Math.round((now - Date.parse(match.updatedAt)) / 1000)
	);
	// Play time only: the clock stands still in setup and the ready-up wait.
	const elapsed = boardSeconds(match, now);
	const playlist = playlists.find(
		(state) => state.playlist.id === match.playlistId
	);
	const modifiers = playlist ? windowModifiers(playlist.current.modifiers) : [];
	const mapLabel = findMapById(match.mapId)?.label ?? match.mapId;
	const aotSide = aotMissionSide(match);
	const { onMap, title } = boardTitle(match.missionTitle, mapLabel);
	const facts = [
		onMap,
		playlist?.playlist.label,
		match.difficulty
			? (DIFFICULTY_LABELS[match.difficulty] ?? match.difficulty)
			: null,
	].filter(Boolean);

	const players = boardPlayers(match);
	const radar = useLiveRadar(match.serverId, match.radar, watching);
	const contracts = boardContracts(match, snapshot);
	const address = match.connectAddress;
	// Expeditions only: null in every other mode.
	const { extraction, haul } = match;
	const extractionLeft =
		extraction?.open && extraction.closesAt
			? Math.max(0, Math.ceil((Date.parse(extraction.closesAt) - now) / 1000))
			: 0;
	// A report is up to 5 seconds old, so the page closes the Teleporter
	// itself when the time comes.
	const extractionOpen = extractionLeft > 0 && !lost;
	// The match's sounds are for the mercs in it, not for a watcher.
	useMatchSounds(
		{
			extraction: extractionOpen,
			lost,
			paid: new Set(
				contracts.filter((row) => row.done).map((row) => row.contract.id)
			),
			phase: match.phase,
			wave: match.wave,
		},
		!watching
	);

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
			aria-label={watching ? "Live match" : "Your match"}
			className={`lv ${lost ? "is-lost" : ""} ${watching ? "is-watch" : ""} ${hasRadarMap(match.mapId) ? "has-map" : ""}`}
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
						<Breakable text={title} />
					</h2>
					<ul>
						{facts.map((fact) => (
							<li key={fact}>{fact}</li>
						))}
						{aotSide ? (
							<li>
								<AotTags side={aotSide} />
							</li>
						) : null}
						{modifiers.map((modifier) => (
							<li key={modifier.id}>
								<ModifierTag modifier={modifier} />
							</li>
						))}
					</ul>
				</div>
				<div className="rn-stub lv-clock">
					<MatchStage match={match} />
					<span role="timer">{formatDuration(elapsed)}</span>
				</div>
			</header>

			<WaveTrack lost={lost} match={match} now={now} />

			<RadarBoard match={match} radar={radar} />

			<div className="lv-body">
				<LiveSquad
					address={watching ? null : address}
					best={bestStats(players)}
					match={match}
					players={players}
				/>
				{watching ? null : (
					<LiveSide
						contracts={contracts}
						extraction={extraction}
						extractionLeft={extractionOpen ? extractionLeft : 0}
						haul={haul}
						onOpenContracts={onOpenContracts}
						players={players}
						xpEarned={match.xpEarned}
					/>
				)}
			</div>

			<footer className="lv-foot">
				{/* Never a server id or its address: the address rides only
				    inside Rejoin's steam://connect link. */}
				<p>
					<ServerPing location={match.location} pingUrl={match.pingUrl} />
				</p>
				{lost ? (
					<p className="lv-foot__age" role="status">
						{`No report for ${formatDuration(age)}`}
					</p>
				) : null}
				{watching ? (
					<Link className="rn-btn rn-btn--sm" href="/live">
						Every live match
					</Link>
				) : null}
				{/* A private server's match has no watch page to share. */}
				{watching || match.watchable === false ? null : (
					<button
						className="rn-btn rn-btn--sm"
						data-testid="live-watch-link"
						onClick={() => copyWatchLink(match.serverId)}
						type="button"
					>
						Copy watch link
					</button>
				)}
				{address && !watching ? (
					<GameLink
						address={address}
						className="rn-btn rn-btn--sm"
						mapId={match.mapId}
						verb="rejoin"
					>
						Rejoin
					</GameLink>
				) : null}
			</footer>
		</section>
	);
}

/** The clock's stage: "Endless" for endless survival, else the wave. */
function MatchStage({ match }: { match: LiveMatch }) {
	if (isEndlessSurvival(match)) {
		return (
			<>
				<span>Survival</span>
				<b className="is-word">Endless</b>
			</>
		);
	}
	return (
		<>
			<span>Wave</span>
			<b>
				{match.wave}
				{match.waves ? <small>of {match.waves}</small> : null}
			</b>
		</>
	);
}
