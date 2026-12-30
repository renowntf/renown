"use client";

// The loading screen: the art a merc has in the "loading" slot, the mission
// on a card, one tip and the hazard bar. The frame shows it while the home lobby loads
// and while TF2 opens for a match (launch.ts). TF2's own loading screen is
// the map's, set by the game: this one is the site's.

import Image from "next/image";
import { useEffect, useState } from "react";

import { artImage, findArt } from "../lobby/lobby-art";
import { useLobbyLook } from "../lobby/use-lobby-look";
import { COVER_PHOTO_SIZES } from "../map-photos";
import { Breakable } from "../portal/shared";

import "../../styles/loading-screen.css";

/** One line each, and only what the rules say. */
export const LOADING_TIPS: readonly string[] = [
	"Kills, assists, credits and time in a run are all Renown XP.",
	"Clear a mission fast for more stars. Stars pay XP, and all XP fills your season pass.",
	"Every level pays Australium bars. Spend them on spells and cosmetics in the Store.",
	"In Expeditions, leave through the Teleporter to bank your haul. Leave any other way and it is gone.",
	"Punch in every day. A streak pays more XP.",
	"Invite Steam friends from the lobby. The whole party queues together.",
	"Nothing sold on Renown changes combat.",
];

const TIP_MS = 6000;

export interface LoadingCard {
	/** Under the title: the site, the server. */
	detail?: string | null;
	/** Over the title: "Deploying", "Renown". */
	kicker: string;
	title: string;
}

export function LoadingScreen({
	artKey,
	back = "Back to the lobby",
	card,
	hint,
	missionPhoto,
	onClose,
	status,
}: {
	/** Shows this art instead of the equipped one: the picker's "Play it". */
	artKey?: string;
	/** The words on the way back. */
	back?: string;
	card: LoadingCard;
	/** A second line under the status, such as what to do if TF2 did not open. */
	hint?: string | null;
	/** The photograph of the mission's map, for the art that shows the site. */
	missionPhoto: string;
	/** With it, the screen has a way back; without, it waits for the site. */
	onClose?: () => void;
	/** What is loading: "Opening Team Fortress 2". */
	status: string;
}) {
	const look = useLobbyLook();
	const art = findArt("loading", artKey ?? look.loading);
	// The first tip is the same on the server and in the browser; the rest
	// follow once the page runs.
	const [tip, setTip] = useState(0);
	useEffect(() => {
		const timer = window.setInterval(
			() => setTip((index) => (index + 1) % LOADING_TIPS.length),
			TIP_MS
		);
		return () => window.clearInterval(timer);
	}, []);
	const mission = (
		<>
			<span className="ls-card__kicker">{card.kicker}</span>
			<b className="ls-card__title">
				<Breakable text={card.title} />
			</b>
			{card.detail ? (
				<span className="ls-card__detail">{card.detail}</span>
			) : null}
		</>
	);
	return (
		<div className="ls" data-art={art.key}>
			<div className="ls__art">
				<Image
					alt=""
					// The page's largest picture: fetched ahead of the scripts.
					fetchPriority="high"
					fill
					priority
					// The lobby's backdrop sizes (map-photos.ts): the preload is
					// the same file the lobby then draws, sharp on a phone too.
					sizes={COVER_PHOTO_SIZES}
					src={artImage(art, missionPhoto)}
					style={{ objectPosition: art.focus }}
				/>
			</div>
			<div className="ls-card ls-card--plate">{mission}</div>
			<div className="ls__foot">
				<p aria-live="polite" className="ls__status" role="status">
					<b>{status}</b>
					{hint ? <small>{hint}</small> : null}
				</p>
				<p className="ls__tip" key={tip}>
					<span>Tip</span>
					{LOADING_TIPS[tip]}
				</p>
				{onClose ? (
					<button className="rn-btn rn-btn--sm" onClick={onClose} type="button">
						{back}
					</button>
				) : null}
				<span aria-hidden="true" className="ls__bar" />
			</div>
		</div>
	);
}
