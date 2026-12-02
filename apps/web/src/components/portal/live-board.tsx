"use client";

// The live board: what the home screen shows on top while the signed-in
// player is in a match. It follows the in-game Mann vs. Machine scoreboard:
// the wave, then the squad with class and numbers, then the player's own
// contracts and what the match has paid so far. Every number comes from the
// game server's report; nothing here is made up.

import type {
	ContractDefinition,
	LiveMatch,
	LiveMatchPlayer,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { findMapById, TF_CLASS_IDS } from "@renown/game-data";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef } from "react";
import { toast } from "sonner";

import {
	DIFFICULTY_LABELS,
	mapHeroImage,
	progressLine,
	windowModifiers,
} from "../playlist-data";
import { playSound, type SoundId } from "../sound";
import { LIVE_LOST_AFTER_MS } from "../use-live-match";
import {
	Breakable,
	CLASS_ICON_URLS,
	DUCK_JOURNAL_IMAGE_URL,
	EmptyState,
	formatDuration,
	formatNumber,
	Glyph,
	Meter,
	MVM_CASH_IMAGE_URL,
	Rule,
	SlipPay,
} from "./shared";

const CLASS_LABELS: Readonly<Record<string, string>> = {
	demoman: "Demoman",
	engineer: "Engineer",
	heavy: "Heavy",
	medic: "Medic",
	pyro: "Pyro",
	scout: "Scout",
	sniper: "Sniper",
	soldier: "Soldier",
	spy: "Spy",
};

type StatKey = "damage" | "tankDamage" | "healing" | "support" | "credits";

/** The columns of the in-game scoreboard, in its order. */
const STATS: readonly { key: StatKey; label: string }[] = [
	{ key: "damage", label: "Damage" },
	{ key: "tankDamage", label: "Tank" },
	{ key: "healing", label: "Healing" },
	{ key: "support", label: "Support" },
	{ key: "credits", label: "Money" },
];

const MAX_CONTRACTS = 4;
const MAX_WAVE_TILES = 12;

/** A number that fits a phone column: 131,230 becomes 131K. */
function shortNumber(value: number): string {
	if (value < 10_000) {
		return formatNumber(value);
	}
	if (value < 100_000) {
		return `${(Math.floor(value / 100) / 10).toFixed(1)}K`;
	}
	if (value < 1_000_000) {
		return `${Math.floor(value / 1000)}K`;
	}
	return `${(Math.floor(value / 100_000) / 10).toFixed(1)}M`;
}

function ordinal(place: number): string {
	const tail = place % 100;
	if (tail >= 11 && tail <= 13) {
		return `${place}th`;
	}
	return `${place}${["th", "st", "nd", "rd"][place % 10] ?? "th"}`;
}

type BoardContract = {
	contract: ContractDefinition;
	done: boolean;
	gained: number;
};

/** The player's contracts that the server reported, moved ones first. */
function boardContracts(
	match: LiveMatch,
	snapshot: PortalSnapshot
): readonly BoardContract[] {
	const known = new Map<string, ContractDefinition>();
	for (const contract of [
		...snapshot.seasonContracts,
		...snapshot.missionContracts,
		...snapshot.mapContracts,
		...snapshot.masteryContracts,
		...snapshot.weeklyMissions.map((rotation) => rotation.mission),
		...snapshot.dailyExpeditions.map((rotation) => rotation.contract),
		snapshot.dailyMission.contract,
	]) {
		if (!known.has(contract.id)) {
			known.set(contract.id, contract);
		}
	}
	const rows = match.contracts.flatMap((entry): BoardContract[] => {
		const definition = known.get(entry.id);
		if (!definition) {
			return [];
		}
		const progress = Math.min(entry.progress, definition.goal);
		return [
			{
				contract: { ...definition, progress },
				done: progress >= definition.goal,
				gained: progress - Math.min(entry.startProgress, progress),
			},
		];
	});
	// A contract finished before this match is old news.
	const current = rows.filter((row) => !row.done || row.gained > 0);
	current.sort((a, b) => {
		if (a.gained > 0 !== b.gained > 0) {
			return a.gained > 0 ? -1 : 1;
		}
		return (
			b.contract.progress / Math.max(1, b.contract.goal) -
			a.contract.progress / Math.max(1, a.contract.goal)
		);
	});
	return current;
}

function WaveTrack({ match }: { match: LiveMatch }) {
	const { phase, robotsLeft, robotsTotal, wave, waves, waveStars } = match;
	const tiles =
		waves && waves <= MAX_WAVE_TILES
			? Array.from({ length: waves }, (_, index) => index + 1)
			: [];
	const showRobots =
		phase === "wave" &&
		robotsLeft !== null &&
		robotsTotal !== null &&
		robotsTotal > 0;
	const destroyed = showRobots
		? Math.round(((robotsTotal - robotsLeft) / robotsTotal) * 100)
		: 0;
	return (
		<div className="lv-waves">
			{tiles.length > 0 ? (
				<ol aria-label={`Wave ${wave} of ${waves}`} className="lv-waves__row">
					{tiles.map((tile) => {
						const cleared = tile < wave || phase === "won";
						const stars = waveStars[tile - 1];
						let state = "";
						if (cleared) {
							state = "is-clear";
						} else if (tile === wave) {
							state = "is-now";
						}
						return (
							<li className={state} key={tile}>
								<b>{tile}</b>
								{cleared && stars !== undefined ? (
									<span aria-label={`${stars} of 5 stars`} role="img">
										<Glyph name="star" />
										{stars}
									</span>
								) : null}
							</li>
						);
					})}
				</ol>
			) : null}
			{showRobots ? (
				<p className="lv-bots">
					<span
						aria-label={`${destroyed}% of this wave destroyed`}
						aria-valuemax={100}
						aria-valuemin={0}
						aria-valuenow={destroyed}
						role="progressbar"
						style={{ "--fill": `${100 - destroyed}%` } as CSSProperties}
					>
						<i />
					</span>
					<b>{formatNumber(robotsLeft)}</b>
					{robotsLeft === 1 ? "robot left" : "robots left"}
				</p>
			) : null}
			{phase === "setup" ? (
				<p className="lv-bots">
					<span className="rn-tag rn-tag--gold">Between waves</span>
				</p>
			) : null}
		</div>
	);
}

function MercRow({
	best,
	player,
}: {
	best: Readonly<Record<StatKey, number>>;
	player: LiveMatchPlayer;
}) {
	const classLabel = player.classId ? CLASS_LABELS[player.classId] : null;
	const facts = [
		classLabel ?? "Choosing a class",
		player.seasonLevel === null ? null : `Season ${player.seasonLevel}`,
	].filter(Boolean);
	return (
		<li
			className={`rn-row lv-merc ${player.isYou ? "is-on" : ""} ${player.alive ? "" : "is-down"}`}
		>
			<span className="lv-merc__class">
				{player.classId ? (
					<Image
						alt=""
						height={72}
						src={CLASS_ICON_URLS[player.classId] ?? ""}
						width={96}
					/>
				) : (
					<i>?</i>
				)}
			</span>
			{player.avatarUrl ? (
				// biome-ignore lint/performance/noImgElement: a Steam avatar from another host
				<img
					alt=""
					className="lv-merc__face"
					height={36}
					loading="lazy"
					src={player.avatarUrl}
					width={36}
				/>
			) : null}
			<span className="rn-row__name">
				{player.displayName}
				<small>
					{player.isYou ? "You · " : ""}
					{facts.join(" · ")}
				</small>
			</span>
			{player.alive ? null : <span className="rn-stamp">Down</span>}
			<dl className="lv-merc__stats">
				{STATS.map((stat) => {
					const value = player[stat.key];
					return (
						<div
							className={value > 0 && value === best[stat.key] ? "is-best" : ""}
							key={stat.key}
						>
							<dt>{stat.label}</dt>
							<dd>
								<span className="lv-full">{formatNumber(value)}</span>
								<span className="lv-short">{shortNumber(value)}</span>
							</dd>
						</div>
					);
				})}
			</dl>
		</li>
	);
}

/** The Teleporter tile: the time left while it is open, else how many
 * cleared waves away the next one is. 0 waves means it opens when the next
 * wave starts; null means the open one has just run out. */
function ExtractionState({
	left,
	waves,
}: {
	left: number;
	waves: number | null;
}) {
	if (left > 0) {
		return (
			<dd>
				<span role="timer">{formatDuration(left)}</span>
				<small>open</small>
			</dd>
		);
	}
	if (waves === null) {
		return <dd>Closed</dd>;
	}
	if (waves < 1) {
		return <dd>Next wave</dd>;
	}
	return (
		<dd>
			{waves}
			<small>{waves === 1 ? "wave away" : "waves away"}</small>
		</dd>
	);
}

interface HeardState {
	/** The Expedition's Teleporter is open. */
	extraction: boolean;
	lost: boolean;
	paid: ReadonlySet<string>;
	phase: LiveMatch["phase"];
	wave: number;
}

/** The one sound for what changed since the last report, loudest news first,
 * so a report that clears a wave and pays a contract does not play both. */
function newsSound(before: HeardState, after: HeardState): SoundId | null {
	if (after.lost && !before.lost) {
		return "notify";
	}
	if (after.phase !== before.phase) {
		if (after.phase === "won") {
			return "level-up";
		}
		if (after.phase === "lost") {
			return "error";
		}
	}
	// The way out opens for a minute: it is the news of that report.
	if (after.extraction && !before.extraction) {
		return "notify";
	}
	if ([...after.paid].some((id) => !before.paid.has(id))) {
		return "medal";
	}
	const cleared =
		after.wave > before.wave ||
		(before.phase === "wave" && after.phase === "setup");
	return cleared ? "xp" : null;
}

/** The board's sounds, like the match's own HUD: a chime when the board first
 * shows, then one sound per piece of news. Nothing for a report that only
 * moves numbers. */
function useMatchSounds(heard: HeardState) {
	const last = useRef<HeardState | null>(null);
	useEffect(() => {
		const before = last.current;
		last.current = heard;
		const id = before ? newsSound(before, heard) : "notify";
		if (id) {
			playSound(id);
		}
	}, [heard]);
}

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

	const players = [...match.players].sort(
		(a, b) => b.damage - a.damage || a.displayName.localeCompare(b.displayName)
	);
	const best = Object.fromEntries(
		STATS.map((stat) => [
			stat.key,
			Math.max(0, ...players.map((player) => player[stat.key])),
		])
	) as Record<StatKey, number>;
	const openSeats = Math.max(0, match.maxPlayers - players.length);
	const you = players.find((player) => player.isYou);
	const damagePlace = you ? players.indexOf(you) + 1 : 0;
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

	function copyInvite() {
		if (!address) {
			return;
		}
		navigator.clipboard
			.writeText(`steam://connect/${address}`)
			.then(() => toast.success("Invite link copied"))
			.catch(() => toast.error(`Copy failed. The address is ${address}`));
	}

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
					<span>Wave</span>
					<b>
						{match.wave}
						{match.waves ? <small>of {match.waves}</small> : null}
					</b>
					<span role="timer">{formatDuration(elapsed)}</span>
				</div>
			</header>

			<WaveTrack match={match} />

			<div className="lv-body">
				<div className="lv-squad">
					<Rule note={`${players.length} of ${match.maxPlayers} mercs`}>
						Squad
					</Rule>
					<div aria-hidden="true" className="lv-cols">
						{STATS.map((stat) => (
							<span key={stat.key}>{stat.label}</span>
						))}
					</div>
					<ul className="rn-rows lv-roster">
						{players.map((player) => (
							<MercRow best={best} key={player.id} player={player} />
						))}
						{openSeats > 0 ? (
							<li className="lv-seat">
								<span>
									{openSeats} open {openSeats === 1 ? "seat" : "seats"}
								</span>
								{address ? (
									<button
										className="rn-btn rn-btn--sm"
										onClick={copyInvite}
										type="button"
									>
										Copy invite
									</button>
								) : null}
							</li>
						) : null}
					</ul>
					<ul aria-label="Classes on the squad" className="lv-lineup">
						{TF_CLASS_IDS.map((classId) => {
							const total = players.filter(
								(player) => player.classId === classId
							).length;
							return (
								<li
									aria-label={`${CLASS_LABELS[classId]}: ${total}`}
									className={total > 0 ? "" : "is-missing"}
									key={classId}
									title={CLASS_LABELS[classId]}
								>
									<Image
										alt=""
										height={48}
										src={CLASS_ICON_URLS[classId] ?? ""}
										width={64}
									/>
									{total > 1 ? <span className="rn-count">{total}</span> : null}
								</li>
							);
						})}
					</ul>
				</div>

				<div className="lv-side">
					<Rule note="This match">Your contracts</Rule>
					{contracts.length > 0 ? (
						<ul className="rn-slips">
							{contracts.slice(0, MAX_CONTRACTS).map((row) => (
								<li
									className={`rn-slip ${row.done ? "is-done" : ""}`}
									key={row.contract.id}
								>
									<div className="rn-slip__body">
										<b>
											<Breakable text={row.contract.title} />
										</b>
										<Meter
											max={row.contract.goal}
											value={row.contract.progress}
										/>
										<small>
											{progressLine(row.contract)}
											{row.gained > 0 ? (
												<em className="lv-gain">+{formatNumber(row.gained)}</em>
											) : null}
										</small>
									</div>
									<SlipPay reward={row.contract.reward} />
									{row.done ? <span className="rn-stamp">Paid</span> : null}
								</li>
							))}
						</ul>
					) : (
						<EmptyState title="No contract progress reported" />
					)}
					<button
						className="rn-btn rn-btn--sm pl-more"
						onClick={onOpenContracts}
						type="button"
					>
						All contracts
					</button>

					<dl className="rn-panel lv-haul">
						<div className="is-gold">
							<dt>XP this match</dt>
							<dd>
								<Image alt="" height={40} src={MVM_CASH_IMAGE_URL} width={40} />
								{formatNumber(match.xpEarned)}
							</dd>
						</div>
						<div>
							<dt>Ducks so far</dt>
							<dd>
								<Image
									alt=""
									height={34}
									src={DUCK_JOURNAL_IMAGE_URL}
									width={34}
								/>
								{formatNumber(match.ducksEarned)}
							</dd>
						</div>
						{extraction ? (
							<>
								<div data-testid="live-haul">
									<dt>Haul at risk</dt>
									<dd>
										{formatNumber(haul)}
										<small>XP</small>
									</dd>
								</div>
								<div
									className={extractionOpen ? "is-gold" : ""}
									data-testid="live-extraction"
								>
									<dt>Extraction</dt>
									<ExtractionState
										left={extractionOpen ? extractionLeft : 0}
										// Open in the last report, over by the page's clock.
										waves={extraction.open ? null : extraction.inWaves}
									/>
								</div>
							</>
						) : null}
						{you ? (
							<>
								<div>
									<dt>Your money</dt>
									<dd>${formatNumber(you.credits)}</dd>
								</div>
								<div>
									<dt>Damage rank</dt>
									<dd>
										{ordinal(damagePlace)}
										<small>of {players.length}</small>
									</dd>
								</div>
							</>
						) : null}
					</dl>
				</div>
			</div>

			<footer className="lv-foot">
				<p>
					<b>{match.serverLabel || match.serverId}</b>
					{address ? <span>{address}</span> : null}
				</p>
				<p className="lv-foot__age" role="status">
					{lost
						? `No report for ${formatDuration(age)}`
						: `Report ${age} s ago`}
				</p>
				{address ? (
					<a className="rn-btn rn-btn--sm" href={`steam://connect/${address}`}>
						Rejoin
					</a>
				) : null}
			</footer>
		</section>
	);
}
