// The season pass sheet's painted header: the season's character, name and
// dates, and your level with the XP to the next one.

import type { BattlePassDefinition } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";
import { preload } from "react-dom";

import { optimizedImage } from "@/lib/optimized-image";

import { daysLeftLabel } from "../season-pass-view";
import type { PassLevel } from "./season-pass-level";
import { formatDay } from "./season-pass-words";
import { formatNumber, Meter } from "./shared";

import "../../styles/season-pass.css";

export function PassHead({
	authenticated,
	daysLeft,
	pass,
	progress: { atCap, level, xpInto, xpStep },
	seasonLabel,
}: {
	authenticated: boolean;
	daysLeft: number | null;
	pass: BattlePassDefinition;
	progress: PassLevel;
	seasonLabel: string;
}) {
	const wideArt = optimizedImage(pass.art.background, 1920);
	const phoneArt = optimizedImage(pass.art.background, 828);
	// The painting is a CSS background, which the browser finds only after
	// every stylesheet has loaded. It is the largest thing on the first
	// screen, so ask for it with the page: the phone size on a phone (the
	// 720px break in season-pass/phone.css), the wide one elsewhere.
	preload(phoneArt, {
		as: "image",
		fetchPriority: "high",
		media: "(max-width: 720px)",
	});
	preload(wideArt, {
		as: "image",
		fetchPriority: "high",
		media: "(min-width: 721px)",
	});
	const artVars = {
		"--bp-art": `url("${wideArt}")`,
		"--bp-art-phone": `url("${phoneArt}")`,
	} as CSSProperties;
	return (
		<header className="bp-head" style={artVars}>
			<Image
				alt=""
				className="bp-head__character"
				height={260}
				priority={false}
				src={pass.art.character}
				unoptimized
				width={260}
			/>
			<div className="bp-head__text">
				<p className="bp-head__kicker">{seasonLabel}</p>
				<h2>{pass.name} pass</h2>
				<p className="bp-head__tagline">{pass.tagline}</p>
				<ul className="bp-head__facts">
					<li data-urgent={daysLeft !== null && daysLeft <= 3 ? "" : undefined}>
						{daysLeft === null ? "One month" : daysLeftLabel(daysLeft)}
					</li>
					<li>
						{formatDay(pass.startDate)} to {formatDay(pass.endDate)}
					</li>
					<li>{pass.levels} levels</li>
				</ul>
			</div>
			<div className="bp-head__level">
				{/* While the sign-in check runs, a merc who was here before reads
				    "Your level" (season-pass/header.css, lib/merc-mark.ts). */}
				{authenticated ? null : (
					<span className="bp-head__guest">Not signed in</span>
				)}
				<span className={authenticated ? undefined : "bp-head__yours"}>
					Your level
				</span>
				<b>
					{level === null ? "?" : level}
					<small> of {pass.levels}</small>
				</b>
				{level === null ? null : (
					<>
						<Meter
							gold
							max={atCap ? 1 : xpStep}
							thin
							value={atCap ? 1 : xpInto}
						/>
						<small>
							{atCap
								? "Every level is yours"
								: `${formatNumber(xpStep - xpInto)} XP to level ${level + 1}`}
						</small>
					</>
				)}
			</div>
		</header>
	);
}
