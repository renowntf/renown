// Parts 1 to 5 of the Season 0 page: how a match goes. The playlists, the
// squad, contracts and medals, the map, and extraction.

import { PLAYLISTS } from "@renown/game-data";
import Image from "next/image";

import { capitalized, PLAYLIST_COUNT_WORD } from "@/lib/site";
import { Glyph } from "../portal/shared";
import { MEDALS, playlistPhoto } from "./season-facts";
import { Part } from "./season-part";
import { SquadBoard } from "./squad-board";

/** Part 1: every playlist, one stop each. */
export function PlaylistsPart() {
	const count = capitalized(PLAYLIST_COUNT_WORD);
	return (
		<Part
			id="playlists"
			kicker={`One schedule, ${PLAYLIST_COUNT_WORD} ways to fight. Pick by the time you have.`}
			mark={count}
			number={1}
			title={`${count} playlists`}
		>
			<ol className="s0-tour">
				{PLAYLISTS.map((playlist, index) => (
					<li
						className="s0-stop"
						data-accent={playlist.accent}
						id={`pl-${playlist.id}`}
						key={playlist.id}
					>
						<figure className="s0-stop__photo">
							<Image
								alt=""
								fill
								sizes="(max-width: 860px) 94vw, 560px"
								src={playlistPhoto(playlist.id)}
							/>
							<span className="s0-stop__sign">
								<span className="rn-coin">
									<Glyph name={playlist.id} />
								</span>
								{playlist.label}
							</span>
						</figure>
						<div className="s0-stop__text">
							<div className="s0-stop__head">
								<span className="s0-stop__pin">{index + 1}</span>
								<span className="s0-sticker">New playlist</span>
							</div>
							<p className="s0-stop__tag">
								{playlist.tagline} · {playlist.durationLabel}
								{playlist.xpMultiplier > 1
									? ` · ${playlist.xpMultiplier}x XP`
									: ""}
							</p>
							<h3>{playlist.label}</h3>
							<p>{playlist.description}</p>
							<ul className="s0-ticks">
								{playlist.versusStock.map((line) => (
									<li key={line}>{line}</li>
								))}
							</ul>
						</div>
					</li>
				))}
			</ol>
		</Part>
	);
}

/** Part 2: squads, with the demo board. */
export function SquadPart() {
	return (
		<Part
			id="squad"
			kicker="Bring your friends, pick the fights, and queue as one."
			mark="squad"
			number={2}
			title="Bring your squad"
			world="teal"
		>
			<div className="s0-copy s0-copy--wide">
				<p>
					Party up with Steam friends, up to six. Pick the missions, or only the
					ones nobody has cleared, and queue as one.
				</p>
			</div>
			<SquadBoard />
			<p className="s0-demo-note">
				Try it: a demo with example mercs.{" "}
				<span className="s0-note">Comes with the first servers</span>
			</p>
		</Part>
	);
}

/** Part 3: contracts and the medals they pay. */
export function ContractsPart() {
	return (
		<Part
			id="contracts"
			kicker="Do the job, get the medal. Eighteen of them this season."
			mark="medals"
			number={3}
			title="Contracts and medals"
			world="wine"
		>
			<div className="s0-split">
				<div className="s0-copy">
					<p>
						Every robot, heal and backstab counts toward a contract. Finish a
						season contract and its hand-painted medal is yours to keep.
					</p>
				</div>
				<ul className="s0-medals">
					{MEDALS.map(([id, name, goal]) => (
						<li key={id}>
							<button aria-label={`${name}: ${goal}`} type="button">
								<Image
									alt=""
									height={96}
									src={`/assets/renown/medals/${id}.webp`}
									width={96}
								/>
								<span aria-hidden="true" className="s0-medals__tip">
									<b>{name}</b>
									{goal}
								</span>
							</button>
						</li>
					))}
				</ul>
			</div>
		</Part>
	);
}

/** Part 4: the painted map of the Badlands. */
export function MapPart() {
	return (
		<Part
			id="map"
			kicker="Every site on one sheet, laid out like Mann Co.'s own map."
			mark="Badlands"
			number={4}
			title="The Badlands, surveyed"
			world="sand"
		>
			<figure className="s0-figure s0-figure--map">
				<Image
					alt="The painted map of the Badlands with the Hale River, the Gravel Sea and Badwater Basin"
					height={1400}
					sizes="(max-width: 1040px) 94vw, 980px"
					src="/assets/art/badlands.webp"
					width={2000}
				/>
				<figcaption>
					Play is now a field map. This rotation's sites are pinned photos; the
					rest wait their turn.
				</figcaption>
			</figure>
		</Part>
	);
}

/** Part 5: extraction from an Expedition. */
export function ExtractionPart() {
	return (
		<Part
			id="extraction"
			kicker="Expeditions now have a way out, and something to lose."
			mark="haul"
			number={5}
			title="Grab the haul, find the door"
			world="ember"
		>
			<div className="s0-split s0-split--art-left">
				<figure className="s0-figure s0-figure--tilt">
					<Image
						alt="A RED Teleporter: the way out of an Expedition with your haul"
						height={1024}
						sizes="(max-width: 760px) 94vw, 520px"
						src="/assets/tf2/art/red-teleporter.webp"
						width={1536}
					/>
				</figure>
				<ol className="s0-steps">
					<li>
						<b>Grab</b>
						<span>
							Every credit also fills your haul. It grows each wave you survive.
						</span>
					</li>
					<li>
						<b>Hold on</b>
						<span>A grave revive keeps it all. Respawning costs half.</span>
					</li>
					<li>
						<b>Get out</b>
						<span>
							Every 3 waves a RED Teleporter opens. Stand on it 6 seconds to
							bank it as XP.
						</span>
					</li>
				</ol>
			</div>
		</Part>
	);
}
