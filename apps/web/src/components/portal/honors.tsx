"use client";

// Honours on the site: the day's title holders as a shelf of award rosettes,
// and the small rosette a holder wears next to their name. Every honour uses
// the one honour colour (HONOR_COLOR), so they read as one family.

import {
	formatHonorValue,
	HONOR_COLOR,
	HONORS,
	type HonorDefinition,
	type HonorHolder,
	type HonorsAnswer,
	honorRegionLabel,
	honorsHeldBy,
	honorXpBoost,
} from "@renown/game-data";
import type { CSSProperties } from "react";

import { useHonors } from "../use-honors";
import { Face } from "./party-parts";
import { Rule } from "./shared";

import "../../styles/honors.css";

const COLOR_STYLE = { "--honor": HONOR_COLOR } as CSSProperties;

/** A TF2 award rosette: two ribbon tails, a pleated ring and a star, or a
 *  crown for a region's Warlord. */
function Rosette({ crown = false, size }: { crown?: boolean; size: number }) {
	const pleats = Array.from({ length: 16 }, (_, index) => index * 22.5);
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
				{pleats.map((angle) => (
					<path
						d="M0 -28 7 -24 0 -16 -7 -24Z"
						fill="var(--honor)"
						key={angle}
						transform={`rotate(${angle})`}
					/>
				))}
				<circle fill="#2a2725" r="18" />
				<circle fill="none" r="16" stroke="#e7b53b" strokeWidth="2.5" />
				{crown ? (
					<path
						d="M-10 7H10L11.5 -6 5 -1 0 -9 -5 -1 -11.5 -6Z"
						fill="#e7b53b"
						stroke="#a97a1f"
						strokeLinejoin="round"
						strokeWidth="1.2"
					/>
				) : (
					<path
						d="M0 -10 2.9 -3.6 9.5 -3.1 4.5 1.3 6 7.9 0 4.4 -6 7.9 -4.5 1.3 -9.5 -3.1 -2.9 -3.6Z"
						fill="#e7b53b"
					/>
				)}
			</g>
		</svg>
	);
}

function hoursLeft(endsAt: string, now: number): number {
	return Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 3_600_000));
}

/** The honours a merc holds now, as small rosettes with their titles, and
 *  the XP boost they add up to. */
export function HeldTitles({
	compact = false,
	honors,
	showBoost = false,
	steamId,
}: {
	compact?: boolean;
	honors: HonorsAnswer | null;
	/** Show "+15% XP" after the rosettes: for the merc's own name. */
	showBoost?: boolean;
	steamId: string | null | undefined;
}) {
	const held: readonly HonorDefinition[] = steamId
		? honorsHeldBy(honors, steamId)
		: [];
	if (held.length === 0) {
		return null;
	}
	const boost = steamId ? honorXpBoost(honors, steamId) : 0;
	return (
		<span
			className={`hn-held ${compact ? "is-compact" : ""}`}
			style={COLOR_STYLE}
			title={`${held.map((honor) => honor.title).join(", ")}: +${boost}% XP today`}
		>
			{held.map((honor) => (
				<span className="hn-held__one" key={honor.id}>
					<Rosette crown={honor.region !== null} size={compact ? 16 : 20} />
					{compact ? (
						<span className="sr-only">{honor.title}</span>
					) : (
						honor.title
					)}
				</span>
			))}
			{showBoost && boost > 0 ? (
				<span className="hn-boost">+{boost}% XP</span>
			) : null}
		</span>
	);
}

/** "+15% XP": the boost a merc's honours add up to, or nothing. */
export function HonorBoost({
	honors,
	steamId,
}: {
	honors: HonorsAnswer | null;
	steamId: string | null | undefined;
}) {
	const boost = steamId ? honorXpBoost(honors, steamId) : 0;
	if (boost <= 0) {
		return null;
	}
	return (
		<span
			className="hn-boost hn-boost--inline"
			title="XP boost from your honours today"
		>
			+{boost}% XP
		</span>
	);
}

function Plaque({
	holder,
	honor,
}: {
	holder: HonorHolder;
	honor: HonorDefinition;
}) {
	const region = honorRegionLabel(honor);
	return (
		<li className={`hn-card ${region ? "is-warlord" : ""}`}>
			<Rosette crown={region !== null} size={58} />
			<div className="hn-card__text">
				<b className="hn-card__title">{honor.title}</b>
				<span className="hn-card__who">
					<Face image={holder.image} name={holder.displayName} size={22} />
					<span>{holder.displayName}</span>
				</span>
				<small>{formatHonorValue(honor, holder.value)}</small>
				<span className="hn-boost hn-card__boost">+{honor.xpBoost}% XP</span>
			</div>
		</li>
	);
}

/** Today's honours: the region Warlords, then the daily honours, each with
 *  its holder, their winning number and the XP boost it gives. */
export function HonorsBoard({
	honors,
	mySteamId = null,
	now,
}: {
	honors: HonorsAnswer | null;
	/** The signed-in merc, so the board can say what their titles pay. */
	mySteamId?: string | null;
	now: number;
}) {
	if (!honors || honors.holders.length === 0) {
		return null;
	}
	const rows = HONORS.flatMap((honor) => {
		const holder = honors.holders.find((entry) => entry.honorId === honor.id);
		return holder ? [{ holder, honor }] : [];
	});
	const warlords = rows.filter((row) => row.honor.region !== null);
	const daily = rows.filter((row) => row.honor.region === null);
	const mine = mySteamId ? honorXpBoost(honors, mySteamId) : 0;
	return (
		<section
			aria-label="Today's honours"
			className="hn-board"
			style={COLOR_STYLE}
		>
			<Rule note={`${hoursLeft(honors.endsAt, now)} h left`}>
				Today's honours
				{mine > 0 ? (
					<span className="hn-boost hn-boost--inline">You: +{mine}% XP</span>
				) : null}
			</Rule>
			{warlords.length > 0 ? (
				<ul
					aria-label="Region Warlords"
					className="hn-shelf hn-shelf--warlords"
				>
					{warlords.map((row) => (
						<Plaque key={row.honor.id} {...row} />
					))}
				</ul>
			) : null}
			{daily.length > 0 ? (
				<ul className="hn-shelf">
					{daily.map((row) => (
						<Plaque key={row.honor.id} {...row} />
					))}
				</ul>
			) : null}
		</section>
	);
}

/** The board with its own data, for screens that do not fetch honours. */
export function TodaysHonors({ now }: { now: number }) {
	const honors = useHonors();
	return <HonorsBoard honors={honors} now={now} />;
}
