// The header of the update page (/season-0): the painted picture, the logo,
// the title, the way in, and every playlist as a headliner. The title is the
// update's name alone, never a season (R-23).

import { PLAYLISTS } from "@renown/game-data";
import Image from "next/image";

import { PLAYLIST_COUNT_WORD } from "@/lib/site";
import { PlayOrEnlistLink } from "../enlist-cta";
import { GateNote } from "../gate-note";
import { Coin } from "../portal/shared";
import { SantaHat } from "../portal/smissmas-art";
import { StringLights } from "../portal/string-lights";
import { playlistPhoto } from "./season-facts";
import { SEASON_UPDATE } from "./season-update";

/** The painted header, with the playlists along its foot. */
export function SeasonHero() {
	return (
		<header className="s0-hero">
			<Image
				alt="Coal Town at night: the Mann Mining Company office and the bomb hatch behind the fence"
				className="s0-hero__art"
				fill
				priority
				sizes="100vw"
				src="/assets/tf2/art/coal-town-night.webp"
			/>
			<StringLights className="xm-only" />
			<div className="s0-hero__title">
				<span className="s0-hero__markwrap">
					<Image
						alt="Renown"
						className="s0-hero__mark"
						height={214}
						priority
						src="/assets/renown/logo/rosette-round-hero.png"
						width={240}
					/>
					{/* Smissmas: the emblem wears the B.M.O.C. */}
					<SantaHat className="s0-hero__hat xm-only" />
				</span>
				<p className="s0-hero__kicker xm-hide">{SEASON_UPDATE.kicker}</p>
				<p className="s0-hero__kicker xm-only">
					{SEASON_UPDATE.kicker} · Smissmas at the Foundry
				</p>
				<h1>
					<span>{SEASON_UPDATE.name}</span>
				</h1>
				<div className="s0-hero__actions">
					<PlayOrEnlistLink className="s0-btn s0-btn--go" />
					<a className="s0-btn" href="#versus">
						What is Renown?
					</a>
				</div>
				<GateNote className="s0-hero__gate" />
			</div>
			<ul
				aria-label={`The ${PLAYLIST_COUNT_WORD} playlists`}
				className="s0-headliners"
			>
				{PLAYLISTS.map((playlist, index) => (
					<li data-accent={playlist.accent} key={playlist.id}>
						<a href={`#pl-${playlist.id}`}>
							<span className="s0-headliners__photo">
								{/* The first row is the page's largest paint on a phone, so it
								    comes first. A photo is never wider than its column
								    (update-tour/hero.css, narrow.css). */}
								<Image
									alt=""
									fetchPriority={index < 2 ? "high" : undefined}
									fill
									priority={index < 2}
									sizes="(max-width: 860px) min(45vw, 200px), 220px"
									src={playlistPhoto(playlist.id)}
								/>
							</span>
							<Coin className="s0-headliners__coin" glyph={playlist.id} />
							<b>{playlist.label}</b>
							<small>{playlist.durationLabel}</small>
						</a>
					</li>
				))}
			</ul>
		</header>
	);
}
