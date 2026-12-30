"use client";

// Honours on the site: the day's title holders as a board on the side of
// Records > Leaderboards, and the title a holder wears on their card. Every
// honour uses the one honour colour (HONOR_COLOR), so they read as one family.

import {
	formatHonorValue,
	HONOR_COLOR,
	HONORS,
	type HonorsAnswer,
	honorsHeldBy,
	honorXpPercent,
} from "@renown/game-data";
import type { CSSProperties } from "react";

import { Board } from "../board-gate";
import { useHonors } from "../use-honors";
import { Rule } from "./shared";

import "../../styles/honors.css";

const COLOR_STYLE = { "--honor": HONOR_COLOR } as CSSProperties;
const PLEATS = Array.from({ length: 16 }, (_, index) => index * 22.5);

/** A TF2 award rosette: two ribbon tails, a pleated ring and a star, or a
 *  crown for a region's Warlord. */
function Rosette({ crown, size }: { crown: boolean; size: number }) {
	return (
		<svg
			aria-hidden="true"
			className="hn-rosette"
			height={size}
			viewBox="0 0 64 72"
			width={size}
		>
			<path d="M20 38 12 70l10-6 6 8 6-30Z" fill="var(--honor)" />
			<path d="M44 38 52 70l-10-6-6 8-6-30Z" fill="var(--honor)" />
			<path d="M20 38 12 70l10-6 6 8 6-30Z" fill="rgba(0,0,0,.22)" />
			<g transform="translate(32 30)">
				{PLEATS.map((angle) => (
					<path
						d="M0 -28 7 -24 0 -16 -7 -24Z"
						fill="var(--honor)"
						key={angle}
						transform={`rotate(${angle})`}
					/>
				))}
				<circle fill="#2a2725" r="18" />
				<circle fill="none" r="16" stroke="#e7b53b" strokeWidth="2.5" />
				<path
					d={
						crown
							? "M-10 7H10L11.5 -6 5 -1 0 -9 -5 -1 -11.5 -6Z"
							: "M0 -10 2.9 -3.6 9.5 -3.1 4.5 1.3 6 7.9 0 4.4 -6 7.9 -4.5 1.3 -9.5 -3.1 -2.9 -3.6Z"
					}
					fill="#e7b53b"
				/>
			</g>
		</svg>
	);
}

/** The honour a merc wears today, or nothing. With `all`, every honour they
 *  hold and the extra XP those give: for their own page. */
export function HeldTitles({
	all = false,
	steamId,
}: {
	all?: boolean;
	steamId: string | null | undefined;
}) {
	const honors = useHonors();
	const held = honors && steamId ? honorsHeldBy(honors.holders, steamId) : [];
	if (!honors || held.length === 0) {
		return null;
	}
	const percent = honorXpPercent(held, honors);
	return (
		<span className="hn-held" style={COLOR_STYLE}>
			{(all ? held : held.slice(0, 1)).map((honor) => (
				<span className="hn-held__one" key={honor.id}>
					<Rosette crown={honor.region !== null} size={16} />
					{honor.title}
				</span>
			))}
			{all && percent > 0 ? (
				<span className="hn-boost">{`+${percent}% XP`}</span>
			) : null}
		</span>
	);
}

/** Today's honours: the region Warlords, then the daily honours, each with
 *  its holder, their winning number and the extra XP it gives. */
export function HonorsBoard({ honors }: { honors: HonorsAnswer }) {
	const rows = HONORS.flatMap((honor) => {
		const holder = honors.holders.find((entry) => entry.honorId === honor.id);
		return holder
			? [{ holder, honor, percent: honorXpPercent([honor], honors) }]
			: [];
	});
	return (
		<Board kind="runs" rows={rows}>
			<section
				aria-label="Daily honours"
				className="sv-done"
				data-testid="honors-board"
				style={COLOR_STYLE}
			>
				<Rule note="Yesterday's best mercs">Daily honours</Rule>
				<ul className="rn-rows">
					{rows.map(({ holder, honor, percent }) => (
						<li className="rn-row sv-done__row" key={honor.id}>
							<Rosette crown={honor.region !== null} size={30} />
							<span className="rn-row__name">
								{holder.displayName}
								<small>
									{`${honor.title} · ${formatHonorValue(honor, holder.value)}`}
								</small>
							</span>
							{percent > 0 ? (
								<span className="rn-row__value">
									<span className="hn-boost">{`+${percent}% XP`}</span>
								</span>
							) : null}
						</li>
					))}
				</ul>
			</section>
		</Board>
	);
}
