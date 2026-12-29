"use client";

// The top of a map's profile: its poster, a print of the map with the name
// lettered the way the map's own art letters it (map-themes.ts, map-fonts.ts),
// the brief under it and the map by the numbers.

import Image from "next/image";
import { type ReactNode, useEffect, useRef } from "react";

import type { MapTheme } from "../map-themes";
import type { CrowdRating } from "../use-mission-ratings";
import { RatingStars } from "./rating-stars";

/** Poster lettering with its loud words marked: Decoy's board underlines
 *  "IS" and "NOT". */
const LOUD_SPLIT = /(\b[A-Z]{2,}\b)/;
const LOUD_WORD = /^[A-Z]{2,}$/;
const SPACES = /\s+/;

function lettered(text: string): ReactNode[] {
	return text.split(LOUD_SPLIT).map((part, index) =>
		LOUD_WORD.test(part) ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: fixed text
			<em key={index}>{part}</em>
		) : (
			part
		)
	);
}

/** Shrinks the lettered name until its longest word fits the poster: the
 *  23 typefaces run from very narrow to very wide, and a name never breaks
 *  inside a word. */
function useFitLettering(key: string) {
	const ref = useRef<HTMLHeadingElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: refit per map
	useEffect(() => {
		const heading = ref.current;
		const frame = heading?.parentElement;
		if (!(heading && frame)) {
			return;
		}
		let width = -1;
		// Less-motion gives every element a very short transition, and a size
		// that is still on its way reads as the old size: measure with none.
		heading.style.setProperty("transition", "none", "important");
		const fit = () => {
			heading.style.setProperty("--mp-fit", "1");
			const over = heading.scrollWidth / Math.max(heading.clientWidth, 1);
			if (over > 1) {
				heading.style.setProperty("--mp-fit", (0.985 / over).toFixed(4));
			}
		};
		const observer = new ResizeObserver(() => {
			if (frame.clientWidth !== width) {
				width = frame.clientWidth;
				fit();
			}
		});
		observer.observe(frame);
		let live = true;
		const refit = () => {
			if (live) {
				fit();
			}
		};
		document.fonts.ready.then(refit);
		// The name's own typeface can land after "ready": a fit made on the
		// stand-in face leaves the real, wider letters cut at the edge.
		document.fonts.addEventListener("loadingdone", refit);
		return () => {
			live = false;
			document.fonts.removeEventListener("loadingdone", refit);
			observer.disconnect();
		};
	}, [key]);
	return ref;
}

/** The words on a map's poster. A stock map takes them from its theme, the
 *  way Valve's own art words it; a Workshop map (credit is not null) credits
 *  the people who made it. */
export function posterWords(
	theme: MapTheme,
	label: string,
	credit: string | null
) {
	const workshop = credit !== null;
	const by = credit ? credit.charAt(0).toUpperCase() + credit.slice(1) : null;
	// The poster letters the name the way the map's own art spells it.
	const title = theme.title ?? label;
	// The longest word sets how big the name can be lettered and still fit.
	const longest = Math.max(...title.split(SPACES).map((word) => word.length));
	let tagline: ReactNode = by;
	if (theme.tagline) {
		tagline = lettered(theme.tagline);
	}
	return {
		caption: theme.caption ?? (workshop ? `Steam Workshop · ${label}` : label),
		chars: Math.max(longest, 5),
		kicker:
			theme.kicker ??
			(workshop ? `Steam Workshop${credit ? ` · ${credit}` : ""}` : "Map"),
		over: theme.over ?? (workshop ? "From the Steam Workshop" : null),
		scene:
			theme.scene ??
			(workshop
				? `A community map from the Steam Workshop${credit ? `, ${credit}` : ""}, run on Renown's servers.`
				: `${label}, one of TF2's own maps, run on Renown's servers.`),
		tagline,
		title,
	};
}

export type PosterWords = ReturnType<typeof posterWords>;

/** The map by the numbers, on the brief. */
export interface MapFacts {
	missions: number;
	rating: CrowdRating | undefined;
	records: number;
	robots: number;
	waves: number;
}

export function MapPoster({
	facts,
	label,
	mapId,
	photo,
	snapshot,
	words: { caption, kicker, over, scene, tagline, title },
}: {
	facts: MapFacts;
	label: string;
	mapId: string;
	/** The print the poster is made of. */
	photo: string;
	/** A Workshop map's own picture, pinned up as a snapshot. */
	snapshot: string | null;
	words: PosterWords;
}) {
	const lettering = useFitLettering(mapId);
	const { missions, rating, records, robots, waves } = facts;
	return (
		<header className="mp-hero">
			<div className="mp-poster">
				<div className="mp-poster__print">
					<Image
						alt=""
						className="mp-poster__photo"
						fill
						priority
						sizes="100vw"
						src={photo}
					/>
					<span aria-hidden="true" className="mp-poster__ink" />
					<div className="mp-lockup">
						{over ? <p className="mp-lockup__over">{lettered(over)}</p> : null}
						<h2 ref={lettering}>{title}</h2>
						{tagline ? <p className="mp-lockup__tag">{tagline}</p> : null}
					</div>
					{/* A Workshop picture is a small square with the author's
					    own logo on it, so it is pinned up as a snapshot and
					    not blown up to fill the poster. */}
					{snapshot ? (
						<span aria-hidden="true" className="mp-snapshot">
							<Image
								alt=""
								height={512}
								sizes="(max-width: 760px) 70vw, 440px"
								src={snapshot}
								width={512}
							/>
						</span>
					) : null}
				</div>
				<p className="mp-poster__caption">
					<span>{caption}</span>
				</p>
				<div className="mp-brief">
					<div className="mp-brief__text">
						<p className="mp-brief__kicker">{kicker}</p>
						<p className="mp-brief__scene">{scene}</p>
					</div>
					<ul aria-label={`${label} by the numbers`} className="mp-facts">
						<li>
							<b>{missions}</b>
							<span>{missions === 1 ? "mission" : "missions"}</span>
						</li>
						<li>
							<b>{waves}</b>
							<span>{waves === 1 ? "wave" : "waves"}</span>
						</li>
						{robots > 0 ? (
							<li>
								<b>{robots}</b>
								<span>robot types</span>
							</li>
						) : null}
						{/* A map nobody has cleared yet shows no zero here. */}
						{records > 0 ? (
							<li>
								<b>{records}</b>
								<span>{records === 1 ? "record set" : "records set"}</span>
							</li>
						) : null}
						{rating ? (
							<li className="mp-facts__rating">
								<b>{rating.stars.toFixed(1)}</b>
								<RatingStars bare rating={rating} size="sm" />
								<span>
									{rating.count.toLocaleString("en-US")}{" "}
									{rating.count === 1 ? "rating" : "ratings"}
								</span>
							</li>
						) : null}
					</ul>
				</div>
			</div>
		</header>
	);
}
