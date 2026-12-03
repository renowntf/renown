// The season pass sheet's painted header: the season's character, name and
// dates, and your level with the XP to the next one.

import type { BattlePassDefinition } from "@renown/game-data";
import { BATTLE_PASS_LEVELS } from "@renown/game-data";
import Image from "next/image";
import type { CSSProperties } from "react";

import { daysLeftLabel } from "../season-pass-view";
import type { PassLevel } from "./season-pass-level";
import { formatDay } from "./season-pass-words";
import { formatNumber, Meter } from "./shared";

export function PassHead({
	authenticated,
	daysLeft,
	onClose,
	pass,
	progress: { atCap, level, xpInto, xpStep },
	seasonLabel,
}: {
	authenticated: boolean;
	daysLeft: number | null;
	onClose: () => void;
	pass: BattlePassDefinition;
	progress: PassLevel;
	seasonLabel: string;
}) {
	const artVars = {
		"--bp-art": `url("${pass.art.background}")`,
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
					<li>{BATTLE_PASS_LEVELS} levels</li>
				</ul>
			</div>
			<div className="bp-head__level">
				<span>{authenticated ? "Your level" : "Not signed in"}</span>
				<b>
					{level === null ? "?" : level}
					<small> of {BATTLE_PASS_LEVELS}</small>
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
			<button
				className="rn-btn rn-btn--sm bp-head__close"
				data-sound="panel-close"
				onClick={onClose}
				type="button"
			>
				Close
			</button>
		</header>
	);
}
