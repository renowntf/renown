"use client";

// A mission's or map's crowd rating, drawn the TF2 way: five gold stars
// filled to the average, the score lettered beside them, and how many mercs
// rated it. With `spread`, a three-band bar shows how the answers split
// (Very good, Good, Bad). The numbers come from use-mission-ratings.ts.

import "../../styles/ratings.css";

import type { CrowdRating } from "../use-mission-ratings";

const FIVE = [1, 2, 3, 4, 5];
const STAR =
	"M12 1.8l3 6.7 7.3.8-5.5 4.9 1.6 7.2L12 17.7l-6.4 3.7 1.6-7.2L1.7 9.3 9 8.5z";

function StarRow() {
	return (
		<>
			{FIVE.map((star) => (
				<svg aria-hidden="true" key={star} viewBox="0 0 24 24">
					<path d={STAR} />
				</svg>
			))}
		</>
	);
}

function plural(count: number, one: string, many: string): string {
	return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

export function RatingStars({
	bare = false,
	className,
	empty,
	rating,
	size = "md",
	spread = false,
}: {
	/** Only the stars: the score and count are lettered by the caller. */
	bare?: boolean;
	className?: string;
	/** Shown when there are too few ratings to list; nothing when unset. */
	empty?: string;
	rating: CrowdRating | null | undefined;
	size?: "sm" | "md";
	spread?: boolean;
}) {
	if (!rating) {
		return empty ? (
			<span className={`rt-stars is-empty ${className ?? ""}`} data-size={size}>
				<em>{empty}</em>
			</span>
		) : null;
	}
	const fill = Math.max(0, Math.min(100, (rating.stars / 5) * 100));
	const score = rating.stars.toFixed(1);
	const { bad, good, very_good: veryGood } = rating.distribution;
	return (
		<span
			className={`rt-stars ${className ?? ""}`}
			data-size={size}
			title={`Very good ${veryGood}, Good ${good}, Bad ${bad}`}
		>
			<span
				aria-label={`Rated ${score} of 5 by ${plural(rating.count, "merc", "mercs")}`}
				className="rt-stars__row"
				role="img"
			>
				<span className="rt-stars__base">
					<StarRow />
				</span>
				<span className="rt-stars__fill" style={{ width: `${fill}%` }}>
					<StarRow />
				</span>
			</span>
			{bare ? null : (
				<>
					<b className="rt-stars__score">{score}</b>
					<small className="rt-stars__count">
						{plural(rating.count, "rating", "ratings")}
					</small>
				</>
			)}
			{spread ? (
				<span aria-hidden="true" className="rt-spread">
					<i data-band="very_good" style={{ flexGrow: veryGood }} />
					<i data-band="good" style={{ flexGrow: good }} />
					<i data-band="bad" style={{ flexGrow: bad }} />
				</span>
			) : null}
		</span>
	);
}
