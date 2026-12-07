"use client";

// Class mastery: a five-rank track per class, each rank one contract done as
// that class. Ranks show as chevrons under the class emblem, like stripes on
// a sleeve; Rank V turns the emblem Australium and makes you that class's
// Master.

import type {
	ClassMasteryDefinition,
	ClassMasteryProgress,
	MasteryClassId,
	PortalSnapshot,
} from "@renown/game-data";
import {
	CLASS_MASTERY,
	GRAND_MASTERY_TITLE,
	MASTERY_RANKS,
	masteryTitle,
} from "@renown/game-data";
import { useId } from "react";

import { CLASS_ICON_URLS, formatNumber, Meter, Rule } from "./shared";

const NONE: ClassMasteryProgress = { progress: 0, rank: 0 };

export function masteryOf(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	classId: MasteryClassId
): ClassMasteryProgress {
	if (!authenticated) {
		return NONE;
	}
	return snapshot.classMastery?.[classId] ?? NONE;
}

/** The class emblem on a shield, with one chevron per rank. Master is gold. */
export function MasteryEmblem({
	classId,
	rank,
	size = 88,
}: {
	classId: string;
	rank: number;
	size?: number;
}) {
	const id = useId();
	const master = rank >= MASTERY_RANKS.length;
	let plate = ["#d7cdb6", "#b9ae99", "#8f8573"];
	if (master) {
		plate = ["#fff1a8", "#e7b53b", "#9a6a14"];
	} else if (rank > 0) {
		plate = ["#d9645c", "#b8383b", "#6e1f1f"];
	}
	const chevrons = Math.min(rank, 4);
	return (
		<svg
			aria-hidden="true"
			className="cm-emblem"
			data-master={master}
			data-rank={rank}
			height={size * 1.18}
			viewBox="0 0 100 118"
			width={size}
		>
			<defs>
				<linearGradient id={`${id}-plate`} x1="0" x2="0.6" y1="0" y2="1">
					<stop offset="0" stopColor={plate[0]} />
					<stop offset="0.55" stopColor={plate[1]} />
					<stop offset="1" stopColor={plate[2]} />
				</linearGradient>
			</defs>
			{/* The shield: a bevelled edge, then the plate. */}
			<path
				d="M50 2 94 16v38c0 26-19 41-44 50C25 95 6 80 6 54V16z"
				fill={plate[2]}
			/>
			<path
				d="M50 8 88 20v34c0 22-16 35-38 43C28 89 12 76 12 54V20z"
				fill={`url(#${id}-plate)`}
				opacity={rank > 0 ? 1 : 0.55}
			/>
			<circle cx="50" cy="46" fill="#2a2725" opacity="0.2" r="25" />
			<image
				height="44"
				href={CLASS_ICON_URLS[classId] ?? ""}
				opacity={rank > 0 ? 1 : 0.45}
				width="44"
				x="28"
				y="24"
			/>
			{/* Chevrons for ranks I to IV; a star for the Master. */}
			{master ? (
				<path
					d="m50 74 4.4 9 9.9 1.4-7.2 7 1.7 9.8L50 96.6l-8.8 4.6 1.7-9.8-7.2-7 9.9-1.4z"
					fill="#fff6cf"
					stroke="#9a6a14"
					strokeWidth="1.6"
				/>
			) : (
				Array.from({ length: chevrons }, (_, index) => (
					<path
						d={`M34 ${74 + index * 6}l16 6 16-6v4l-16 6-16-6z`}
						fill="#f3e9cf"
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed chevrons
						key={index}
						stroke="#2a2725"
						strokeWidth="1"
					/>
				))
			)}
		</svg>
	);
}

function rankLabel(rank: number): string {
	const entry = MASTERY_RANKS[rank - 1];
	return entry ? `Rank ${entry.numeral} · ${entry.title}` : "Unranked";
}

/** A class's five ranks as a row of contract tickets, and its Master title. */
export function MasteryTrack({
	definition,
	mastery,
}: {
	definition: ClassMasteryDefinition;
	mastery: ClassMasteryProgress;
}) {
	const { progress, rank } = mastery;
	return (
		<ol className="cm-track">
			{definition.steps.map((step, index) => {
				const entry = MASTERY_RANKS[index];
				let state = "locked";
				if (index < rank) {
					state = "done";
				} else if (index === rank) {
					state = "current";
				}
				return (
					<li className="cm-step" data-state={state} key={step.task}>
						<span className="cm-step__numeral">{entry?.numeral}</span>
						<span className="cm-step__rank">
							{definition.label} {entry?.title}
						</span>
						<b className="cm-step__task">{step.task}</b>
						{state === "current" ? (
							<span className="cm-step__meter">
								<Meter max={step.goal} value={Math.min(progress, step.goal)} />
								<small>
									{formatNumber(Math.min(progress, step.goal))} /{" "}
									{formatNumber(step.goal)}
								</small>
							</span>
						) : null}
						<em className="cm-step__pay">
							{state === "done"
								? "Done"
								: `+${formatNumber(entry?.xp ?? 0)} XP`}
						</em>
					</li>
				);
			})}
		</ol>
	);
}

/** The mastery panel for one class, on the Loadout. */
export function ClassMasteryPanel({
	classId,
	mastery,
}: {
	classId: MasteryClassId;
	mastery: ClassMasteryProgress;
}) {
	const definition = CLASS_MASTERY.find((entry) => entry.id === classId);
	if (!definition) {
		return null;
	}
	const master = mastery.rank >= MASTERY_RANKS.length;
	return (
		<section
			aria-label={`${definition.label} mastery`}
			className="cm-panel"
			data-master={master}
		>
			<div className="cm-panel__head">
				<MasteryEmblem classId={classId} rank={mastery.rank} />
				<div>
					<p className="rn-eyebrow">{definition.label} mastery</p>
					<h3>
						{master ? `${definition.label} Master` : rankLabel(mastery.rank)}
					</h3>
					<p className="cm-panel__pitch">{definition.pitch}</p>
				</div>
				<div className="cm-panel__prize">
					<span>{master ? "Title earned" : "Rank V pays the title"}</span>
					<b>{definition.label} Master</b>
				</div>
			</div>
			<MasteryTrack definition={definition} mastery={mastery} />
		</section>
	);
}

/** All nine classes at a glance, on Contracts. */
export function ClassMasteryBoard({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const all = CLASS_MASTERY.map((definition) => ({
		definition,
		mastery: masteryOf(snapshot, authenticated, definition.id),
	}));
	const masters = all.filter(
		({ mastery }) => mastery.rank >= MASTERY_RANKS.length
	).length;
	return (
		<section aria-label="Class mastery" className="cm-board">
			<Rule
				note={`${authenticated ? `${masters} of 9 mastered · ` : ""}all nine: "${GRAND_MASTERY_TITLE}"`}
			>
				Class mastery
			</Rule>
			<ul className="cm-grid">
				{all.map(({ definition, mastery }) => {
					const master = mastery.rank >= MASTERY_RANKS.length;
					const step = definition.steps[mastery.rank];
					const title = masteryTitle(definition, mastery.rank);
					return (
						<li key={definition.id}>
							<div className="cm-card" data-master={master}>
								<MasteryEmblem
									classId={definition.id}
									rank={mastery.rank}
									size={60}
								/>
								<span className="cm-card__text">
									<small>{title ?? `${definition.label} · unranked`}</small>
									<b>
										{master
											? `${definition.label} Master`
											: (step?.task ?? definition.label)}
									</b>
									{step && !master ? (
										<span className="cm-card__meter">
											{/* A visitor has no progress to show, only the rank. */}
											{authenticated ? (
												<Meter
													max={step.goal}
													value={Math.min(mastery.progress, step.goal)}
												/>
											) : null}
											<small>
												Rank {MASTERY_RANKS[mastery.rank]?.numeral}
												{authenticated
													? `: ${formatNumber(Math.min(mastery.progress, step.goal))} / ${formatNumber(step.goal)}`
													: null}
											</small>
										</span>
									) : (
										<span className="cm-card__done">
											Every rank done. Title: {definition.label} Master
										</span>
									)}
								</span>
							</div>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
