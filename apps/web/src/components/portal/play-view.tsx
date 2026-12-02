"use client";

// The Play screen, which is also the home screen. Left: the field map and the
// maps in this rotation. Right: the order sheet for the chosen playlist, with
// the one green Play button. Under them: your record, contracts, the top
// mercs and the store shelf. PLAY only ever joins a server the API reports.

import type {
	ActivityServer,
	PlaylistEntry,
	PlaylistId,
	PlaylistState,
	PortalSnapshot,
} from "@renown/game-data";
import { getSeasonLevelBadge } from "@renown/game-data";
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
	partySize,
	playerFacing,
	playlistServers,
	rewardLine,
	routeRule,
	windowModifiers,
} from "../playlist-data";
import { HostServerButton } from "../host-server-button";
import SteamSignInButton from "../steam-sign-in-button";
import { FieldMap } from "./field-map";
import {
	AUSTRALIUM_BAR_IMAGE_URL,
	Breakable,
	Coin,
	EmptyState,
	formatNumber,
	localBadgeAsset,
	Meter,
	Rule,
	SlipPay,
	SPELLBOOK_IMAGE_URL,
} from "./shared";

type OpenTab = (tab: "contracts" | "shop" | "stats") => void;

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
				<p>
					{isConnecting
						? `Nothing opened? Start Steam, or type "connect ${server.connectAddress}" in the TF2 console.`
						: `TF2 opens and joins a live ${selected.playlist.label} server${server.mission ? `: ${server.mission}` : ""}.`}
				</p>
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
	let detail = `Nobody is running ${selected.playlist.label} at the moment. This screen checks again every 30 seconds.`;
	if (unreachable) {
		headline = "Server list unreachable";
		detail =
			"We could not reach the server list, so Play stays off. Trying again every 30 seconds.";
	} else if (full) {
		headline = `Every ${selected.playlist.label} server is full`;
		detail = `${servers.length} server${servers.length === 1 ? " is" : "s are"} up with every slot taken. A slot opens when a merc leaves.`;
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
			<p>{detail}</p>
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
	onOpenPass,
	snapshot,
}: {
	authenticated: boolean;
	onOpenPass: () => void;
	snapshot: PortalSnapshot;
}) {
	if (!authenticated) {
		return (
			<div className="rn-panel pl-guest">
				<p className="rn-h2">Start your record</p>
				<ol>
					<li>
						<b>1</b>
						<span>Sign in with Steam. There is nothing to install.</span>
					</li>
					<li>
						<b>2</b>
						<span>Pick a playlist on the map and press Play.</span>
					</li>
					<li>
						<b>3</b>
						<span>TF2 opens and joins the server for you.</span>
					</li>
				</ol>
				<SteamSignInButton />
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
						<span>Next at {formatNumber(progress.seasonXpToNext)}</span>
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
							? `Next at level ${nextReward.level}: ${nextReward.free.label}`
							: "Every level is yours."}
					</span>
				</div>
				<button className="rn-btn rn-btn--sm" onClick={onOpenPass} type="button">
					Open pass
				</button>
			</div>
		</div>
	);
}

function BoardContracts({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const contracts = snapshot.seasonContracts.slice(0, 4);
	if (contracts.length === 0) {
		return (
			<EmptyState title="No contracts posted">
				New contracts arrive with the next rotation.
			</EmptyState>
		);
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
									? `${formatNumber(Math.min(contract.progress, contract.goal))} of ${formatNumber(contract.goal)}`
									: playerFacing(contract.description)}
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

function entryArt(kind: string): string | null {
	if (kind === "australium") {
		return AUSTRALIUM_BAR_IMAGE_URL;
	}
	if (kind === "season-pass") {
		return "/assets/tf2/casual-tier6.png";
	}
	return SPELLBOOK_IMAGE_URL;
}

export function PlayView({
	activityStatus,
	authenticated,
	connecting,
	now,
	onJoin,
	onOpenPass,
	onOpenTab,
	onSelectPlaylist,
	playlists,
	selectedId,
	snapshot,
}: {
	activityStatus: ActivityStatus;
	authenticated: boolean;
	connecting: string | null;
	now: number;
	onJoin: (server: ActivityServer) => void;
	onOpenPass: () => void;
	onOpenTab: OpenTab;
	onSelectPlaylist: (id: PlaylistId) => void;
	playlists: readonly PlaylistState[];
	selectedId: PlaylistId;
	snapshot: PortalSnapshot;
}) {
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
				<EmptyState title="No playlists are running">
					Check back after the next rotation.
				</EmptyState>
			</div>
		);
	}
	const activity = snapshot.activity;
	const { current, next, playlist } = selected;
	const entry: PlaylistEntry | null =
		current.entries.find((candidate) => candidate.id === entryChoice) ??
		current.entries[0] ??
		null;
	const modifiers = windowModifiers(current.modifiers);
	const nextModifiers = windowModifiers(next.modifiers);
	const contract = entry ? findContract(snapshot, entry.contractId) : null;
	const liveMapIds = new Set(
		playlistServers(activity, playlist.id).map((server) => server.mapId)
	);
	const mercs = mercsOnPlaylist(activity, playlist.id);
	const rule = entry ? routeRule(playlist.id, entry) : null;
	const event = snapshot.featuredEvent;
	const topMercs = snapshot.leaderboards.season.slice(0, 5);
	const offers = snapshot.shopItems
		.filter((item) => item.kind !== "subscription")
		.slice(0, 3);

	return (
		<div className="rn-view" data-testid="playlist-picker">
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
						<dl className="rn-panel pl-facts" data-testid="playlist-entry-detail">
							<div>
								<dt>{rule.label}</dt>
								<dd>{rule.text}</dd>
							</div>
							{contract ? (
								<>
									<div>
										<dt>Contract</dt>
										<dd>
											{contract.title}
											<small>{playerFacing(contract.description)}</small>
										</dd>
									</div>
									<div>
										<dt>Reward</dt>
										<dd className="is-gold">{rewardLine(contract.reward)}</dd>
									</div>
								</>
							) : (
								<>
									<div>
										<dt>Site</dt>
										<dd>{entry.mapLabel}</dd>
									</div>
									<div>
										<dt>Pay</dt>
										<dd className="is-gold">
											{playlist.xpMultiplier > 1
												? `${formatMultiplier(playlist.xpMultiplier)} XP from every credit`
												: "Every credit is Renown XP"}
										</dd>
									</div>
								</>
							)}
						</dl>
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
							{entry ? <span className="pl-sheet__site">{entry.mapLabel}</span> : null}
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
							<li>{partySize(playlist)}</li>
							<li>{playlist.durationLabel}</li>
						</ul>
						<p className="pl-sheet__lede">{playlist.description}</p>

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

						<PlayAction
							activity={activity}
							activityStatus={activityStatus}
							connecting={connecting}
							onJoin={onJoin}
							onSelectPlaylist={onSelectPlaylist}
							playlists={playlists}
							selected={selected}
						/>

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
						onOpenPass={onOpenPass}
						snapshot={snapshot}
					/>
				</div>
				<div>
					<Rule note={authenticated ? "Your progress" : "Sign in to track"}>
						Contracts
					</Rule>
					<BoardContracts authenticated={authenticated} snapshot={snapshot} />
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
									<span className="rn-row__pos">{merc.rank}</span>
									<span className="rn-row__name">{merc.displayName}</span>
									<span className="rn-row__value">
										{formatNumber(merc.value)}
										<small>{merc.unit}</small>
									</span>
								</li>
							))}
						</ol>
					) : (
						<EmptyState title="No names on the board yet">
							The first mercs to finish a run this season take the top rows.
						</EmptyState>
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
							const art = entryArt(item.kind);
							return (
								<button
									className="rn-paper rn-offer"
									key={item.id}
									onClick={() => onOpenTab("shop")}
									type="button"
								>
									<span className="rn-offer__art">
										{art ? (
											<Image alt="" height={120} src={art} unoptimized width={160} />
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
