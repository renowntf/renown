"use client";

// One merc's row of the debrief's squad loot: who they are, their crates
// opening one by one, and the XP they earned counting up.

import type { DebriefMerc, RunDebrief } from "@renown/game-data";
import { debriefXpTotal } from "@renown/game-data";
import Image from "next/image";

import { UnboxMiniCrate } from "../unbox/unbox-reveal";
import { dropCue, lookOf, quality } from "./run-debrief-looks";
import { type Step, sameStep, useCountUp } from "./run-debrief-reveal";
import { sentenceCase } from "@/lib/sentence-case";
import { CLASS_ICON_URLS, formatNumber } from "./shared";

export function MercRow({
	debrief,
	isShown,
	latest,
	merc,
	mercIndex,
	slots,
}: {
	debrief: RunDebrief;
	isShown: (step: Step) => boolean;
	/** The step that just played, so only that crate makes a sound. */
	latest: Step | null;
	merc: DebriefMerc;
	mercIndex: number;
	slots: number;
}) {
	const total = debriefXpTotal(merc);
	const totalShown = isShown({ kind: "total", merc: mercIndex });
	const counted = useCountUp(total, totalShown, merc.you ? 900 : 500);
	const classIcon = merc.classId ? CLASS_ICON_URLS[merc.classId] : undefined;
	const rowShown = isShown({ kind: "merc", merc: mercIndex });
	return (
		<li className="db-merc" data-shown={rowShown} data-you={merc.you}>
			<div className="db-merc__who">
				<span className="db-merc__face">
					{merc.avatarUrl ? (
						<Image
							alt=""
							height={56}
							src={merc.avatarUrl}
							unoptimized
							width={56}
						/>
					) : classIcon ? (
						<Image alt="" height={56} src={classIcon} unoptimized width={56} />
					) : (
						<b>{merc.displayName.charAt(0)}</b>
					)}
					{merc.avatarUrl && classIcon ? (
						<Image
							alt={merc.classId ?? ""}
							className="db-merc__class"
							height={22}
							src={classIcon}
							unoptimized
							width={22}
						/>
					) : null}
				</span>
				<span className="db-merc__name">
					<b>{merc.displayName}</b>
					<small>
						{merc.you ? "You" : sentenceCase(merc.classId ?? "Merc")}
						{merc.ribbon ? <em>{merc.ribbon}</em> : null}
					</small>
				</span>
			</div>
			<ul aria-label={`${merc.displayName}'s loot`} className="db-merc__loot">
				{merc.drops.map((drop, dropIndex) => {
					const look = lookOf(drop);
					const goal =
						drop.source === "goal"
							? debrief.goals.find((entry) => entry.id === drop.goalId)
							: undefined;
					const step: Step = {
						drop: dropIndex,
						kind: "drop",
						merc: mercIndex,
					};
					const open = isShown(step);
					const playing = latest !== null && sameStep(latest, step);
					// A short tag on the crate; the full reason is in its title.
					let tag: string | null = null;
					let why = "";
					if (drop.source === "goal") {
						tag = "Team";
						why = ` · objective: ${goal ? goal.label : "met"}`;
					} else if (drop.source === "completion") {
						tag = "Clear";
						why = " · completion bonus";
					}
					return (
						<li
							className="db-drop"
							data-open={open}
							data-rare={look.rare}
							data-source={drop.source}
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
							key={dropIndex}
							style={quality(look.tone)}
							title={
								open
									? `${look.label}${drop.count > 1 ? ` x${drop.count}` : ""}${why}`
									: "Mann Co. crate"
							}
						>
							<UnboxMiniCrate
								cue={playing ? dropCue(drop) : null}
								open={open}
								rare={look.rare}
								rocking={rowShown}
							/>
							<span className="db-drop__item">
								<Image
									alt={open ? look.label : ""}
									height={96}
									src={look.image}
									unoptimized
									width={96}
								/>
								{drop.count > 1 ? (
									<i className="db-drop__count">x{drop.count}</i>
								) : null}
							</span>
							{tag ? <small className="db-drop__tag">{tag}</small> : null}
						</li>
					);
				})}
				{Array.from(
					{ length: Math.max(0, slots - merc.drops.length) },
					(_, index) => (
						<li
							aria-hidden="true"
							className="db-drop is-blank"
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed order
							key={`blank-${index}`}
						/>
					)
				)}
			</ul>
			<p className="db-merc__xp" data-shown={totalShown}>
				<b>+{formatNumber(counted)}</b>
				<small>XP</small>
			</p>
		</li>
	);
}
