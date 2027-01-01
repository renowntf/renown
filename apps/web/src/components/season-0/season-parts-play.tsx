// Parts 1 to 5 of the Season 0 page: how a match goes. The playlists, the
// squad, contracts and medals, the map, and extraction.

import {
	PARTY_MAX_MEMBERS,
	PARTY_MAX_WANTS,
	PLAYLISTS,
	teamSize,
} from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";

import { MediaThumb, MediaViewer } from "@/components/media-viewer";
import { capitalized, PLAYLIST_COUNT_WORD } from "@/lib/site";
import { ModePlan } from "../portal/mode-plan";
import { Coin } from "../portal/shared";
import { NearScreen } from "./near-screen";
import { MEDALS, playlistPhoto } from "./season-facts";
import { Part } from "./season-part";

/** The run plan above says most of it: a stop shows this many of its
 * changes from stock MvM, and folds the rest away. */
const TICKS_SHOWN = 4;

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
								<Coin glyph={playlist.id} />
								{playlist.label}
							</span>
						</figure>
						<div className="s0-stop__text">
							<NearScreen />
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
							<ModePlan mode={playlist.id} />
							<ul className="s0-ticks">
								{playlist.versusStock.slice(0, TICKS_SHOWN).map((line) => (
									<li key={line}>{line}</li>
								))}
							</ul>
							{playlist.versusStock.length > TICKS_SHOWN ? (
								<details className="s0-ticks__more">
									<summary>
										{playlist.versusStock.length - TICKS_SHOWN} more changes
										from stock MvM
									</summary>
									<ul className="s0-ticks">
										{playlist.versusStock.slice(TICKS_SHOWN).map((line) => (
											<li key={line}>{line}</li>
										))}
									</ul>
								</details>
							) : null}
						</div>
					</li>
				))}
			</ol>
		</Part>
	);
}

/** A party of six, in RED like every merc in MvM: real class portraits. */
const PARTY_LINEUP = [
	"soldier",
	"scout",
	"heavy",
	"engineer",
	"medic",
	"demoman",
] as const;

// The biggest party every playlist takes on a day without Big Squad.
const FITS_EVERY_PLAYLIST = Math.min(
	...PLAYLISTS.map((playlist) => teamSize({ ...playlist, modifiers: [] }))
);

/** Part 2: parties and the group queue, as the party rules have them. */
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
			<div className="s0-split">
				<div className="s0-copy">
					<ul aria-label="A party of six mercs" className="s0-party">
						{PARTY_LINEUP.map((merc) => (
							<li key={merc}>
								<Image
									alt={capitalized(merc)}
									height={512}
									sizes="(max-width: 640px) 60px, 88px"
									src={`/assets/renown/portraits/${merc}-red-512.webp`}
									width={512}
								/>
							</li>
						))}
					</ul>
					<p>
						A party is you and your friends in one queue. It holds up to{" "}
						{PARTY_MAX_MEMBERS} mercs, and a party of {FITS_EVERY_PLAYLIST} fits
						every playlist.
					</p>
					<p>
						The queue seats the whole party on one server. A party short of a
						full team still queues, and other mercs from the queue take the open
						seats.
					</p>
					<p>
						Your party stands in the middle of the Play screen. Invite from
						there.
					</p>
					<Link className="s0-btn" href="/">
						Open the Play screen
					</Link>
				</div>
				<ol className="s0-steps">
					<li>
						<b>Party up</b>
						<span>
							Invite Steam friends who play Renown, or share the party&apos;s
							link.
						</span>
					</li>
					<li>
						<b>Pick the fights</b>
						<span>
							The leader ticks the missions on the mission board. Everyone else
							can suggest up to {PARTY_MAX_WANTS}.
						</span>
					</li>
					<li>
						<b>Only uncompleted</b>
						<span>
							Keeps the missions someone in the party has not cleared, the most
							needed first.
						</span>
					</li>
					<li>
						<b>Queue as one</b>
						<span>The leader starts the queue for the whole party.</span>
					</li>
				</ol>
			</div>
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
			<div className="s0-split s0-split--stack">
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

/** The painted map of the Badlands, which opens full screen. */
const BADLANDS_MAP = {
	alt: "The painted map of the Badlands with the Hale River, the Gravel Sea and Badwater Basin",
	height: 1400,
	id: "badlands-map",
	src: "/assets/art/badlands.webp",
	width: 2000,
};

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
				<MediaViewer items={[BADLANDS_MAP]}>
					<MediaThumb
						className="s0-figure__frame"
						item={BADLANDS_MAP}
						sizes="(max-width: 1040px) 94vw, 980px"
					/>
				</MediaViewer>
				<figcaption>
					Play is now this field map. This rotation's sites are pinned on it as
					photos; the rest wait their turn.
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
							Every credit also fills your haul. It grows the longer you
							survive.
						</span>
					</li>
					<li>
						<b>Hold on</b>
						<span>A grave revive keeps it all. Respawning costs half.</span>
					</li>
					<li>
						<b>Get out</b>
						<span>
							Every few minutes a RED Teleporter opens. Stand on it 6 seconds to
							bank it as XP.
						</span>
					</li>
				</ol>
			</div>
		</Part>
	);
}
