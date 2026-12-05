"use client";

// One merc on the Mann Up loot panel (run-debrief-mannup.tsx): the merc in
// stock on the left with their name, ribbon, season pass bar and XP, and on
// the right their loot in rows of six behind the ticket each group came from.

import type {
	DebriefDrop,
	DebriefMerc,
	RunDebrief,
	TfClassLoadout,
} from "@renown/game-data";
import { debriefXpTotal } from "@renown/game-data";
import Image from "next/image";
import { type CSSProperties, useEffect } from "react";

import { playSound } from "../sound";
import { MercStage } from "./merc-stage";
import { ART, LootSlot } from "./run-debrief-mannup-slot";
import { type Step, sameStep, useCountUp } from "./run-debrief-reveal";
import { sentenceCase } from "@/lib/sentence-case";
import { CLASS_ICON_URLS, formatNumber } from "./shared";

/** No worn items: the merc in stock. */
const STOCK: TfClassLoadout = [];
/** A loot row holds six, as in the game. */
const ROW = 6;

/** One group of a merc's loot and the ticket it sits behind. */
export interface Group {
	label: string;
	note: string | null;
	source: DebriefDrop["source"];
	ticket: string;
}

export function MercLoot({
	groups,
	isShown,
	latest,
	merc,
	mercIndex,
	pass,
}: {
	groups: readonly Group[];
	isShown: (step: Step) => boolean;
	latest: Step | null;
	merc: DebriefMerc;
	mercIndex: number;
	pass: RunDebrief["pass"];
}) {
	const started = isShown({ kind: "merc", merc: mercIndex });
	const totalShown = isShown({ kind: "total", merc: mercIndex });
	const total = debriefXpTotal(merc);
	const counted = useCountUp(total, totalShown, merc.you ? 900 : 500);
	const classIcon = merc.classId ? CLASS_ICON_URLS[merc.classId] : undefined;
	const indexed = merc.drops.map((drop, index) => ({ drop, index }));
	const shownGroups = groups.filter((group) =>
		indexed.some(({ drop }) => drop.source === group.source)
	);
	// The ticket tears as this merc's loot starts, as the game punches it.
	const startedNow =
		latest !== null && sameStep(latest, { kind: "merc", merc: mercIndex });
	useEffect(() => {
		if (startedNow) {
			playSound("item-paper", { volume: 0.7 });
		}
	}, [startedNow]);

	return (
		<div className="mu__body" id="mu-panel" role="tabpanel">
			<div className="mu-who">
				<p className="mu-who__name">
					<b>{merc.displayName}</b>
					<small>
						{merc.you ? "You" : sentenceCase(merc.classId ?? "Merc")}
						{merc.ribbon ? <em>{merc.ribbon}</em> : null}
					</small>
				</p>
				{merc.classId ? (
					<MercStage
						classId={merc.classId}
						className="mu-stage"
						fallbackSrc={classIcon ?? `${ART}/crate-1.webp`}
						label={merc.displayName}
						// Stock, in TF2's stand pose for the stock weapon, as the
						// game's victory panel shows each merc holding it.
						loadout={STOCK}
					/>
				) : (
					<span className="mu-stage" />
				)}
				{pass ? <PassProgress pass={pass} run={started} /> : null}
				<p className="mu-who__xp" data-shown={totalShown}>
					<b>+{formatNumber(counted)}</b>
					<small>XP</small>
				</p>
			</div>

			<div className="mu-loot">
				{shownGroups.length === 0 ? (
					<p className="mu-none">No loot this run</p>
				) : null}
				{shownGroups.map((group) => {
					const drops = indexed.filter(
						({ drop }) => drop.source === group.source
					);
					// Blank slots fill the row out to six, as in the game.
					const blanks = Array.from(
						{ length: (ROW - (drops.length % ROW)) % ROW },
						(_, blank) => `blank-${blank}`
					);
					return (
						<div
							className="mu-group"
							data-source={group.source}
							key={group.source}
						>
							<p className="mu-group__label">
								<b>{group.label}</b>
								{group.note ? <small>{group.note}</small> : null}
							</p>
							<div className="mu-group__row">
								<span className="mu-ticket" data-torn={started}>
									<Image
										alt=""
										height={64}
										src={`${ART}/${group.ticket}.webp`}
										unoptimized
										width={64}
									/>
								</span>
								<ul
									aria-label={`${merc.displayName}: ${group.label}`}
									className="mu-slots"
								>
									{drops.map(({ drop, index }) => (
										<LootSlot
											drop={drop}
											dropIndex={index}
											isShown={isShown}
											key={index}
											latest={latest}
											mercIndex={mercIndex}
										/>
									))}
									{blanks.map((blank) => (
										<li
											aria-hidden="true"
											className="mu-slot is-blank"
											key={blank}
										/>
									))}
								</ul>
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}

/** The season pass bar under the reader's merc, filling as the game's Tour
 * of Duty bar does: over 2 s, from where it stood to where it stands. */
function PassProgress({
	pass,
	run,
}: {
	pass: NonNullable<RunDebrief["pass"]>;
	run: boolean;
}) {
	const levelled = pass.after.level > pass.before.level;
	const from = pass.before.xp / pass.before.xpForLevel;
	const to = levelled ? 1 : pass.after.xp / pass.after.xpForLevel;
	return (
		<p
			className="mu-tour"
			data-levelled={levelled}
			data-run={run}
			style={
				{
					"--from": `${Math.round(from * 100)}%`,
					"--to": `${Math.round(to * 100)}%`,
				} as CSSProperties
			}
		>
			<span className="mu-tour__label">Season pass</span>
			<span
				aria-label={`Level ${pass.after.level}, ${formatNumber(pass.after.xp)} of ${formatNumber(pass.after.xpForLevel)} XP`}
				className="mu-tour__bar"
				role="img"
			>
				<i className="mu-tour__was" />
				<i className="mu-tour__fill" />
				<b className="mu-tour__level">
					{levelled
						? `Level ${pass.after.level} reached`
						: `Level ${pass.after.level}`}
				</b>
			</span>
		</p>
	);
}
