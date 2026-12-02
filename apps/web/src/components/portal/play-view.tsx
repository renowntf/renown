"use client";

// The Play screen, which is also the home screen. Left: the field map and the
// maps in this rotation. Right: the order sheet for the chosen playlist, with
// the one green Play button. Under them: your record, contracts, the top
// mercs and the store shelf. PLAY only ever joins a server the API reports.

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
	getSeasonLevelBadge,
	PLAYLISTS,
	timerTrackForPlaylist,
	workshopCredit,
	workshopItemUrl,
} from "@renown/game-data";
import Image from "next/image";
import { useEffect, useState } from "react";

import {
	type ActivityStatus,
	COUNTDOWN_PREFIX,
	DIFFICULTY_LABELS,
	entryFacts,
	findContract,
	formatCountdown,
	formatLocalStart,
	formatMultiplier,
	joinableServer,
	mapHeroImage,
	mercsOnPlaylist,
	objectiveLine,
	partySize,
	playlistServers,
	progressLine,
	rewardLine,
	routeRule,
	windowModifiers,
} from "../playlist-data";
import { HostServerButton } from "../host-server-button";
import type { EnlistmentState } from "../enlistment";
import SteamSignInButton from "../steam-sign-in-button";
import { boardHref, timerMissionId } from "../timer-view";
import type { PartyState } from "../use-party";
import { EnlistAction } from "./enlist-action";
import { FieldMap } from "./field-map";
import { LiveBoard } from "./live-board";
import { PartyBar, PartyPanels } from "./party-bar";
import { QueueAction } from "./queue-action";
import {
	Breakable,
	Coin,
	EmptyState,
	formatNumber,
	Glyph,
	localBadgeAsset,
	Meter,
	MVM_CASH_IMAGE_URL,
	passRewardName,
	Rule,
	rewardArt,
	SlipPay,
	shopArt,
} from "./shared";

type OpenTab = (tab: "contracts" | "shop" | "stats") => void;

const FIVE = [1, 2, 3, 4, 5];
const MAX_WAVE_TILES = 10;

/** How the chosen site is scored, drawn: stars for a mission or an
 * expedition, one tile per wave for a route. The sentence stays as the label
 * for screen readers. */
function RouteMark({
	entry,
	playlistId,
	rule,
}: {
	entry: PlaylistEntry;
	playlistId: PlaylistId;
	rule: { label: string; text: string };
}) {
	if (entry.mode === "expedition") {
		return (
			<div aria-label={rule.text} className="pl-stars" role="img">
				<span className="pl-stars__row">
					{FIVE.map((star) => (
						<span key={star}>
							<Glyph name="star" />
							<i>{star * 10}</i>
						</span>
					))}
				</span>
				<span className="pl-stars__ends">
					<b>Waves survived</b>
				</span>
			</div>
		);
	}
	if (playlistId === "missions" && entry.waves) {
		return (
			<div aria-label={rule.text} className="pl-stars is-climb" role="img">
				<span className="pl-stars__row">
					{FIVE.map((star) => (
						<span key={star}>
							<Glyph name="star" />
						</span>
					))}
				</span>
				<span className="pl-stars__ends">
					<b>1 star: clear it</b>
					<b>5 stars: fastest</b>
				</span>
			</div>
		);
	}
	const first = entry.waves && entry.startWave > 1 ? entry.startWave : 1;
	const count = entry.waves ? entry.waves - first + 1 : 0;
	if (count < 1 || count > MAX_WAVE_TILES) {
		return <p>{rule.text}</p>;
	}
	const withBoss = first > 1;
	return (
		<div aria-label={rule.text} className="pl-waves" role="img">
			<span className="pl-waves__row">
				{Array.from({ length: count }, (_, index) => first + index).map(
					(wave, index) =>
						withBoss && index === count - 1 ? (
							<span className="is-boss" key={wave}>
								<Glyph name="elite" />
							</span>
						) : (
							<span key={wave}>{wave}</span>
						)
				)}
			</span>
			<span className="pl-stars__ends">
				<b>{count === 1 ? "1 wave" : `${count} waves`}</b>
				{withBoss ? <b>Boss wave</b> : null}
			</span>
		</div>
	);
}

function PlayAction({
	activity,
	activityStatus,
	connecting,
	onJoin,
	onSelectPlaylist,
	playlists,
	selected,
}: {
	activity: readonly ActivityServer[];
	activityStatus: ActivityStatus;
	connecting: string | null;
	onJoin: (server: ActivityServer) => void;
	onSelectPlaylist: (id: PlaylistId) => void;
	playlists: readonly PlaylistState[];
	selected: PlaylistState;
}) {
	const id = selected.playlist.id;
	const servers = playlistServers(activity, id);
	const server = joinableServer(activity, id);
	if (activityStatus === "loading" && activity.length === 0) {
		return (
			<div className="pl-go" data-testid="play-action">
				<button className="rn-btn rn-btn--xl" disabled type="button">
					Play
					<small>Checking servers</small>
				</button>
			</div>
		);
	}
	if (server?.connectAddress) {
		const isConnecting = connecting === server.id;
		return (
			<div className="pl-go" data-testid="play-action">
				<button
					className="rn-btn rn-btn--go rn-btn--xl"
					data-testid="play-button"
					onClick={() => onJoin(server)}
					type="button"
				>
					{isConnecting ? "Launching" : "Play"}
					<small>
						{server.players} of {server.maxPlayers} mercs on {server.label}
					</small>
				</button>
				{isConnecting ? (
					<p>
						{`Nothing opened? Start Steam, or type "connect ${server.connectAddress}" in the TF2 console.`}
					</p>
				) : null}
			</div>
		);
	}
	const alternative = playlists.find(
		(state) =>
			state.playlist.id !== id && joinableServer(activity, state.playlist.id)
	);
	const full = servers.length > 0;
	const unreachable = activityStatus === "error" && activity.length === 0;
	let headline = "No server on this playlist right now";

	if (activityStatus === "offline") {
		headline = "You are offline";
	} else if (unreachable) {
		headline = "Server list unreachable";
	} else if (full) {
		headline = `Every ${selected.playlist.label} server is full`;
	}
	return (
		<div className="pl-go" data-testid="play-action">
			<button
				className="rn-btn rn-btn--xl"
				data-testid="play-button"
				disabled
				type="button"
			>
				Play
				<small>{headline}</small>
			</button>

			{alternative ? (
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => onSelectPlaylist(alternative.playlist.id)}
					type="button"
				>
					{alternative.playlist.label} has open slots
				</button>
			) : null}
			<HostServerButton />
		</div>
	);
}

function Record({
	authenticated,
	closed,
	onOpenPass,
	snapshot,
}: {
	authenticated: boolean;
	/** True before the servers open: a guest enlists, nobody plays. */
	closed: boolean;
	onOpenPass: () => void;
	snapshot: PortalSnapshot;
}) {
	if (!authenticated) {
		const steps = closed
			? [
					"Sign in with Steam",
					"Say where you play",
					"Play the day the servers open",
				]
			: [
					"Sign in with Steam",
					"Pick a playlist, press Play",
					"TF2 opens and joins",
				];
		return (
			<div className="rn-panel pl-guest">
				<p className="rn-h2">
					{closed ? "Enlist for Season 0" : "Start your record"}
				</p>
				<ol>
					{steps.map((step, index) => (
						<li key={step}>
							<b>{index + 1}</b>
							<span>{step}</span>
						</li>
					))}
				</ol>
				<SteamSignInButton
					label={closed ? "ENLIST WITH STEAM" : "SIGN IN WITH STEAM"}
				/>
			</div>
		);
	}
	const progress = snapshot.progression;
	const badge = getSeasonLevelBadge(progress.seasonLevel);
	const nextReward = snapshot.seasonPassRewards.find(
		(reward) => reward.level === progress.seasonPassLevel + 1
	);
	return (
		<div className="rn-panel pl-record">
			<div className="pl-rank">
				<Image
					alt=""
					height={132}
					src={localBadgeAsset(badge.imageUrl)}
					unoptimized
					width={132}
				/>
				<div>
					<p className="pl-rank__grade">Season level {progress.seasonLevel}</p>
					<p className="pl-rank__name">{progress.seasonGrade}</p>
					<Meter
						gold
						max={progress.seasonXpToNext - progress.seasonXpForLevel}
						value={progress.seasonXp - progress.seasonXpForLevel}
					/>
					<p className="pl-rank__xp">
						<span>{formatNumber(progress.seasonXp)} XP</span>
						<span>
							Next level at {formatNumber(progress.seasonXpToNext)} XP
						</span>
					</p>
				</div>
			</div>
			<dl className="pl-tally">
				<div>
					<dt>Missions cleared</dt>
					<dd>{formatNumber(progress.missionsCompleted)}</dd>
				</div>
				<div>
					<dt>Best wave</dt>
					<dd>{formatNumber(progress.bestWave)}</dd>
				</div>
				<div>
					<dt>Career level</dt>
					<dd>{formatNumber(progress.careerLevel)}</dd>
				</div>
			</dl>
			<div className="pl-pass">
				<div>
					<b>
						Season pass · Level {progress.seasonPassLevel} of{" "}
						{progress.seasonPassMaxLevel}
					</b>
					<span>
						{nextReward
							? `Next reward at level ${nextReward.level}: ${passRewardName(nextReward.free)}`
							: "Every level is yours."}
					</span>
				</div>
				<button
					className="rn-btn rn-btn--sm"
					onClick={onOpenPass}
					type="button"
				>
					Open pass
				</button>
			</div>
		</div>
	);
}

function BoardContracts({
	authenticated,
	live,
	snapshot,
}: {
	authenticated: boolean;
	live: LiveMatch | null;
	snapshot: PortalSnapshot;
}) {
	// During a match the server's report is newer than the saved profile, so
	// this list must not show an older number than the live board above it.
	const liveProgress = new Map(
		live?.contracts.map((entry) => [entry.id, entry.progress])
	);
	const contracts = snapshot.seasonContracts.slice(0, 4).map((contract) => ({
		...contract,
		progress: Math.min(
			contract.goal,
			Math.max(contract.progress, liveProgress.get(contract.id) ?? 0)
		),
	}));
	if (contracts.length === 0) {
		return <EmptyState title="No contracts posted" />;
	}
	return (
		<ul className="rn-slips">
			{contracts.map((contract) => {
				const done = authenticated && contract.progress >= contract.goal;
				return (
					<li className={`rn-slip ${done ? "is-done" : ""}`} key={contract.id}>
						<div className="rn-slip__body">
							<b>{contract.title}</b>
							{authenticated ? (
								<Meter max={contract.goal} value={contract.progress} />
							) : null}
							<small>
								{authenticated
									? progressLine(contract)
									: objectiveLine(contract)}
							</small>
						</div>
						<SlipPay reward={contract.reward} />
						{done ? <span className="rn-stamp">Paid</span> : null}
					</li>
				);
			})}
		</ul>
	);
}

export function PlayView({
	activityStatus,
	authenticated,
	connecting,
	gate,
	live,
	now,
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
	/** Whether this visitor may play yet, and their place on the list. */
	gate: EnlistmentState;
	/** The match the signed-in player is in right now, if any. */
	live: LiveMatch | null;
	now: number;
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
	const partyOn = party?.availability === "ready" && party.status !== null;
	const queueOpen = partyOn && party?.status?.open === true;
	const selected =
		playlists.find((state) => state.playlist.id === selectedId) ?? playlists[0];
	const [entryChoice, setEntryChoice] = useState<string | null>(null);
	// A new playlist or a new rotation resets the map choice.
	const windowKey = selected
		? `${selected.playlist.id}:${selected.current.key}`
		: "";
	const [entryWindow, setEntryWindow] = useState(windowKey);
	if (entryWindow !== windowKey) {
		setEntryWindow(windowKey);
		setEntryChoice(null);
	}
	useEffect(() => {
		if (!selected) {
			return;
		}
		for (const entry of selected.current.entries) {
			const image = new window.Image();
			image.src = mapHeroImage(entry.mapId);
		}
	}, [selected]);
	if (!selected) {
		return (
			<div className="rn-view" data-testid="playlist-picker">
				<EmptyState title="No playlists are running" />
			</div>
		);
	}
	const activity = snapshot.activity;
	// Enlisting stands in for Play until the API says this visitor may play.
	// Without a network there is no answer, and Play says "offline" as before.
	const closed = !gate.open && activityStatus !== "offline";
	const { current, next, playlist } = selected;
	const versusStock =
		PLAYLISTS.find((entry) => entry.id === playlist.id)?.versusStock ?? [];
	const entry: PlaylistEntry | null =
		current.entries.find((candidate) => candidate.id === entryChoice) ??
		current.entries[0] ??
		null;
	// A community map names its authors and links to its Workshop page.
	const workshopMap = entry ? findWorkshopMap(entry.mapId) : undefined;
	const modifiers = windowModifiers(current.modifiers);
	const nextModifiers = windowModifiers(next.modifiers);
	const contract = entry ? findContract(snapshot, entry.contractId) : null;
	const liveMapIds = new Set(
		playlistServers(activity, playlist.id).map((server) => server.mapId)
	);
	const mercs = mercsOnPlaylist(activity, playlist.id);
	const rule = entry ? routeRule(playlist.id, entry) : null;
	// A mission with an end is timed: link its records board.
	const timerTrack = timerTrackForPlaylist(playlist.id);
	const recordsBoard =
		entry?.mode === "rift" && entry.popfile && timerTrack
			? boardHref(timerMissionId(entry.popfile), timerTrack)
			: null;
	// The first part is the prize itself; the rest comes with it.
	const prize = contract ? rewardLine(contract.reward).split(" · ") : [];
	const event = snapshot.featuredEvent;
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

			{event.multiplier > 1 ? (
				<section aria-label="Bonus event" className="pl-event">
					<span className="rn-tag rn-tag--gold">
						{formatMultiplier(event.multiplier)} XP
					</span>
					<p>
						<b>{event.label}</b>
						{event.description}
					</p>
				</section>
			) : null}

			{party && partyOn ? (
				<>
					<PartyBar
						party={party}
						playlists={playlists}
						queueInSheet={!closed && queueOpen}
					/>
					<PartyPanels party={party} playlists={playlists} />
				</>
			) : null}

			<section aria-label="Field map and orders" className="pl-table">
				<div className="pl-field">
					<FieldMap
						activity={activity}
						chosen={entry}
						onChoose={setEntryChoice}
						playlists={playlists}
						selected={selected}
					/>

					<div className="pl-rotation">
						<Rule note={`Ends ${formatLocalStart(current.endsAt)}`}>
							This rotation
						</Rule>
						<div className="pl-cards">
							{current.entries.map((candidate) => {
								const isOn = candidate.id === entry?.id;
								return (
									<button
										aria-pressed={isOn}
										className={`rn-paper pl-card ${isOn ? "is-on" : ""}`}
										key={candidate.id}
										onClick={() => setEntryChoice(candidate.id)}
										type="button"
									>
										<span className="pl-card__photo">
											<Image
												alt=""
												fill
												sizes="(max-width: 760px) 60vw, 220px"
												src={mapHeroImage(candidate.mapId)}
											/>
											{liveMapIds.has(candidate.mapId) ? (
												<span className="rn-tag rn-tag--red">Live</span>
											) : null}
										</span>
										<b>
											<Breakable text={candidate.title} />
										</b>
										<small>{candidate.subtitle}</small>
									</button>
								);
							})}
						</div>
					</div>

					{entry && rule ? (
						<div
							className="rn-panel pl-facts"
							data-testid="playlist-entry-detail"
						>
							<div className="pl-fact pl-fact--route">
								<h3>{rule.label}</h3>
								<RouteMark entry={entry} playlistId={playlist.id} rule={rule} />
							</div>
							{contract ? (
								<>
									<div className="pl-fact">
										<h3>Contract</h3>
										<div className="pl-fact__body">
											<span className="pl-fact__seal">
												<Glyph name="tab-contracts" />
											</span>
											<div>
												<p>
													<Breakable text={contract.title} />
												</p>
												{authenticated ? (
													<>
														<Meter
															max={contract.goal}
															value={contract.progress}
														/>
														<small>
															{formatNumber(
																Math.min(contract.progress, contract.goal)
															)}{" "}
															of {formatNumber(contract.goal)}
														</small>
													</>
												) : null}
											</div>
										</div>
									</div>
									<div className="pl-fact">
										<h3>Reward</h3>
										<div className="pl-fact__body">
											<Image
												alt=""
												className="pl-fact__prize"
												height={160}
												src={rewardArt(contract.reward)}
												width={160}
											/>
											<div>
												<p className="is-gold">{prize[0]}</p>
												{prize.length > 1 ? (
													<small>{prize.slice(1).join(" · ")}</small>
												) : null}
											</div>
										</div>
									</div>
								</>
							) : (
								<>
									<div className="pl-fact">
										<h3>Site</h3>
										<div className="pl-fact__body">
											<span className="pl-fact__photo">
												<Image
													alt=""
													fill
													sizes="96px"
													src={mapHeroImage(entry.mapId)}
												/>
											</span>
											<div>
												<p>{entry.mapLabel}</p>
											</div>
										</div>
									</div>
									<div className="pl-fact">
										<h3>Pay</h3>
										<div className="pl-fact__body">
											<Image
												alt=""
												className="pl-fact__prize"
												height={160}
												src={MVM_CASH_IMAGE_URL}
												width={160}
											/>
											<div>
												<p className="is-gold">
													{playlist.xpMultiplier > 1
														? `${formatMultiplier(playlist.xpMultiplier)} XP from every credit`
														: "Every credit is Renown XP"}
												</p>
											</div>
										</div>
									</div>
								</>
							)}
						</div>
					) : null}
				</div>

				<aside aria-label="Orders" className="pl-order">
					<div aria-label="Playlists" className="pl-order__tabs" role="tablist">
						{playlists.map((state) => {
							const isOn = state.playlist.id === playlist.id;
							const live = mercsOnPlaylist(activity, state.playlist.id);
							return (
								<button
									aria-controls="playlist-panel"
									aria-selected={isOn}
									className={isOn ? "is-on" : ""}
									data-testid={`playlist-tab-${state.playlist.id}`}
									key={state.playlist.id}
									onClick={() => onSelectPlaylist(state.playlist.id)}
									role="tab"
									type="button"
								>
									{state.playlist.label}
									{live > 0 ? <i>{live}</i> : null}
								</button>
							);
						})}
					</div>

					<div
						className="rn-paper pl-sheet"
						id="playlist-panel"
						key={`${playlist.id}:${entry?.id ?? ""}`}
						role="tabpanel"
					>
						<span className="rn-stub" role="timer">
							{COUNTDOWN_PREFIX[playlist.id]}{" "}
							<b>{formatCountdown(Date.parse(current.endsAt) - now)}</b>
						</span>
						<div className="pl-sheet__head">
							<Coin glyph={playlist.id} />
							<div>
								<h2>{playlist.label}</h2>
								<p>{playlist.tagline}</p>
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
						</div>

						<p className="pl-sheet__eyebrow">
							{mercs > 0
								? `${mercs} merc${mercs === 1 ? "" : "s"} in the field`
								: playlist.cadenceLabel}
						</p>
						<h3 className="pl-sheet__mission">
							<Breakable text={entry?.title ?? playlist.label} />
						</h3>
						<ul className="pl-sheet__facts">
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
							<li>{partySize(playlist)}</li>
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
										Records: world record and best times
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

						{/* For players who know stock MvM: what this playlist changes.
						    Read from the site's own list, since an older API sends no lines. */}
						{versusStock.length > 0 ? (
							<details className="pl-versus">
								<summary>How this differs from normal MvM</summary>
								<ul>
									{versusStock.map((line) => (
										<li key={line}>{line}</li>
									))}
								</ul>
								<a className="rn-textlink" href="/season-0#versus">
									Everything Renown changes
								</a>
							</details>
						) : null}

						{closed ? (
							<EnlistAction authenticated={authenticated} gate={gate} />
						) : party && queueOpen ? (
							<QueueAction now={now} party={party} playlists={playlists} />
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

						<div className="pl-next">
							<p>
								<span>Up next</span>
								<b>in {formatCountdown(Date.parse(next.startsAt) - now)}</b>
							</p>
							<ul>
								{next.entries.map((candidate) => (
									<li key={candidate.id}>
										<b>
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
					</div>
				</aside>
			</section>

			<section className="pl-board">
				<div>
					<Rule note={snapshot.season.label}>Service record</Rule>
					<Record
						authenticated={authenticated}
						closed={closed}
						onOpenPass={onOpenPass}
						snapshot={snapshot}
					/>
				</div>
				<div>
					<Rule note={authenticated ? "Your progress" : "Sign in to track"}>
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
					<Rule note={snapshot.season.label}>Top mercs</Rule>
					{topMercs.length > 0 ? (
						<ol className="rn-rows">
							{topMercs.map((merc) => (
								<li className="rn-row" key={`${merc.rank}-${merc.displayName}`}>
									<span className="rn-row__pos" data-rank={merc.rank}>
										{merc.rank}
									</span>
									<span className="rn-row__name">{merc.displayName}</span>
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

			{offers.length > 0 ? (
				<section>
					<Rule note="Cosmetics only">Mann Co. store</Rule>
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
		</div>
	);
}
