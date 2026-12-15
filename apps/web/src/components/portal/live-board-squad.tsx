// The live board's squad: a scoreboard row per merc (each class shows on its
// own row's coin), then the room left on the server with an invite. Its
// Scoreboard button opens every merc's full line (live-scoreboard.tsx).

import type { LiveMatch, LiveMatchPlayer } from "@renown/game-data";
import Image from "next/image";
import { toast } from "sonner";

import { STATS, type StatKey, shortNumber } from "./live-board-rules";
import { ScoreboardButton } from "./live-scoreboard";
import { isMercDown, mercStanding } from "./live-standing";
import { MercPing } from "./region-ping";
import { CLASS_ICON_URLS, formatNumber, Rule } from "./shared";

function MercRow({
	best,
	player,
}: {
	best: Readonly<Record<StatKey, number>>;
	player: LiveMatchPlayer;
}) {
	const facts = [
		mercStanding(player),
		player.seasonLevel === null ? null : `Season ${player.seasonLevel}`,
	].filter(Boolean);
	const down = isMercDown(player);
	return (
		<li
			className={`rn-row lv-merc ${player.isYou ? "is-on" : ""} ${down ? "is-down" : ""}`}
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
				{/* Pinned to the coin, so a row with an avatar keeps its name and
				    numbers on the same lines as the rows without one. */}
				{player.avatarUrl ? (
					// biome-ignore lint/performance/noImgElement: a Steam avatar from another host
					<img
						alt=""
						className="lv-merc__face"
						height={26}
						loading="lazy"
						src={player.avatarUrl}
						width={26}
					/>
				) : null}
			</span>
			<span className="rn-row__name">
				{player.displayName}
				<small>
					{/* First, so a long line never cuts it off on a phone. */}
					<MercPing ms={player.ping} />
					{player.isYou ? "You · " : ""}
					{facts.join(" · ")}
				</small>
			</span>
			{down ? <span className="rn-stamp">Down</span> : null}
			{/* Between waves only: the API says nothing while a wave runs. */}
			{player.ready === true ? (
				<span className="rn-tag lv-ready">Ready</span>
			) : null}
			<dl className="lv-merc__stats">
				{STATS.map((stat) => {
					const value = player[stat.key];
					return (
						<div
							className={value > 0 && value === best[stat.key] ? "is-best" : ""}
							key={stat.key}
						>
							<dt title={stat.label}>
								<span className="lv-full">{stat.label}</span>
								<span className="lv-short">{stat.short}</span>
							</dt>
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

/** Copies the match's steam://connect link for a friend. */
function copyInvite(address: string) {
	navigator.clipboard
		.writeText(`steam://connect/${address}`)
		.then(() => toast.success("Invite link copied"))
		.catch(() => toast.error(`Copy failed. The address is ${address}`));
}

export function LiveSquad({
	address,
	best,
	match,
	players,
}: {
	address: string | null;
	best: Readonly<Record<StatKey, number>>;
	match: LiveMatch;
	players: readonly LiveMatchPlayer[];
}) {
	const maxPlayers = match.maxPlayers;
	const openSeats = Math.max(0, maxPlayers - players.length);
	return (
		<div className="lv-squad">
			<div className="lv-squad__head">
				<Rule
					note={`${players.length} ${players.length === 1 ? "merc" : "mercs"}`}
				>
					Squad
				</Rule>
				<ScoreboardButton match={match} />
			</div>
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
							{openSeats === 1
								? "Room for 1 more merc"
								: `Room for ${openSeats} more mercs`}
						</span>
						{address ? (
							<button
								className="rn-btn rn-btn--sm"
								onClick={() => copyInvite(address)}
								type="button"
							>
								Copy invite
							</button>
						) : null}
					</li>
				) : null}
			</ul>
		</div>
	);
}
