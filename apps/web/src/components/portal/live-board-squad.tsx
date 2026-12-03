// The live board's squad: a scoreboard row per merc, the open seats with an
// invite, and the classes on the squad.

import type { LiveMatchPlayer } from "@renown/game-data";
import { levelClassLabel, TF_CLASS_IDS } from "@renown/game-data";
import Image from "next/image";
import { toast } from "sonner";

import { STATS, type StatKey, shortNumber } from "./live-board-rules";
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
		player.classId ? levelClassLabel(player.classId) : "Choosing a class",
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
					{/* First, so a long line never cuts it off on a phone. */}
					<MercPing ms={player.ping} />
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
	maxPlayers,
	players,
}: {
	address: string | null;
	best: Readonly<Record<StatKey, number>>;
	maxPlayers: number;
	players: readonly LiveMatchPlayer[];
}) {
	const openSeats = Math.max(0, maxPlayers - players.length);
	return (
		<div className="lv-squad">
			<Rule note={`${players.length} of ${maxPlayers} mercs`}>Squad</Rule>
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
								onClick={() => copyInvite(address)}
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
					const label = levelClassLabel(classId);
					return (
						<li
							aria-label={`${label}: ${total}`}
							className={total > 0 ? "" : "is-missing"}
							key={classId}
							title={label}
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
	);
}
