"use client";

// Class mastery: a five-rank track per class, each rank one contract done as
// that class, in order. Ranks show as chevrons under the class emblem, like
// stripes on a sleeve; Rank V turns the emblem Australium and makes you that
// class's Master, with the Master title and nameplate as the final reward.

import type {
	ClassMasteryDefinition,
	ClassMasteryProgress,
	MasteryClassId,
	MasteryTrackDefinition,
	MasteryTrackId,
	PortalSnapshot,
} from "@renown/game-data";
import {
	CLASS_MASTERY,
	GRAND_MASTERY_TITLE,
	MASTERY_RANKS,
	masteryOpenIndex,
	masteryStepsOf,
	masteryTitle,
} from "@renown/game-data";
import { type CSSProperties, type ReactNode, useId } from "react";

import { BadgeStill } from "../badge-3d/badge-model-3d";
import { badgeModelName } from "../badge-3d/badge-models";
import { classPicture } from "../class-mark-rules";
import { GrandMasteryReward, MasteryFinalReward } from "./class-mastery-reward";
import { formatNumber, Meter, Rule } from "./shared";

import "../../styles/mastery.css";

const NONE: ClassMasteryProgress = { progress: 0, rank: 0 };

export function masteryOf(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	classId: MasteryTrackId
): ClassMasteryProgress {
	if (!authenticated) {
		return NONE;
	}
	return snapshot.classMastery?.[classId] ?? NONE;
}

/** The emblem's 3D model still (#263) from Rank I on; unranked stays drawn. */
function MasteryBadge({
	classId,
	rank,
	size = 88,
}: {
	classId: string;
	rank: number;
	size?: number;
}) {
	const art = <MasteryEmblem classId={classId} rank={rank} size={size} />;
	const model =
		rank > 0 ? badgeModelName({ classId, kind: "mastery", rank }) : null;
	return model ? (
		<BadgeStill
			className="cm-emblem"
			fallback={art}
			height={Math.round(size * 1.18)}
			name={model}
			size={size}
		/>
	) : (
		art
	);
}

/** The class on a shield, with one chevron per rank. Master is gold. The
 * portrait fills the shield's disc and ends on its rim. A charged robot tier
 * brings its own icon and colour. */
export function MasteryEmblem({
	classId,
	icon,
	rank,
	size = 88,
	tint,
}: {
	classId: string;
	icon?: string;
	rank: number;
	size?: number;
	tint?: string;
}) {
	const id = useId();
	const portrait = icon ? null : classPicture(classId, size / 2);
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
				<clipPath id={`${id}-disc`}>
					<circle cx="50" cy="46" r="25" />
				</clipPath>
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
			<circle
				cx="50"
				cy="46"
				fill={tint ?? "#2a2725"}
				opacity={tint ? 0.9 : 0.2}
				r="25"
			/>
			{portrait?.kind === "portrait" ? (
				<image
					clipPath={`url(#${id}-disc)`}
					height="50"
					href={portrait.src}
					opacity={rank > 0 ? 1 : 0.6}
					width="50"
					x="25"
					y="21"
				/>
			) : (
				<image
					height="44"
					href={icon ?? portrait?.src}
					opacity={rank > 0 ? 1 : 0.45}
					width="44"
					x="28"
					y="24"
				/>
			)}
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

/** "Rank I · Recruit". When it wraps, the dot goes down with the rank's
 * name, so no line ends on a dot. */
function RankLabel({ rank }: { rank: number }) {
	const entry = MASTERY_RANKS[rank - 1];
	if (!entry) {
		return "Unranked";
	}
	return (
		<>
			<span className="cm-keep">Rank {entry.numeral}</span>{" "}
			<span className="cm-keep">· {entry.title}</span>
		</>
	);
}

/** XP every rank of a track pays, added up: 4,500. */
const TRACK_XP = MASTERY_RANKS.reduce((sum, entry) => sum + entry.xp, 0);

/** How far along the rail has come into each rank, 0 to 1: a rank already
 * earned is 1, the open rank its contract's share, a locked rank 0. */
function railFill(
	definition: ClassMasteryDefinition,
	mastery: ClassMasteryProgress
): number[] {
	const states = masteryStepsOf(definition, mastery);
	const open = masteryOpenIndex(states);
	return states.map((state, index) => {
		const goal = definition.steps[index]?.goal ?? 0;
		if (state.done) {
			return 1;
		}
		if (index !== open) {
			return 0;
		}
		return goal > 0 ? Math.min(state.progress, goal) / goal : 0;
	});
}

/** A rank's place on the track: done, the open one that counts now, or
 * locked until the ranks below it are done. */
type StepState = "current" | "done" | "locked";

function stepState(done: boolean, index: number, open: number): StepState {
	if (done) {
		return "done";
	}
	return index === open ? "current" : "locked";
}

/** The highest rank done (its title is the one worn), and the lowest rank
 * still open, or -1 once all are done. Ranks go in order; a rank done early
 * under the old rules is kept. */
function masteryMarks(
	definition: MasteryTrackDefinition,
	mastery: ClassMasteryProgress
): { best: number; next: number } {
	const states = masteryStepsOf(definition, mastery);
	return {
		best: states.reduce(
			(best, state, index) => (state.done ? index + 1 : best),
			0
		),
		next: states.findIndex((state) => !state.done),
	};
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;

/** A class's five ranks as a ladder: a rail runs through a plate for each
 * rank and fills in red as the ranks are earned. The open rank shows how far
 * off it is; the ranks above it are locked. Each plate holds its rank's
 * contract and pay; Rank V's holds the Master title. */
export function MasteryTrack({
	definition,
	mastery,
}: {
	definition: ClassMasteryDefinition;
	mastery: ClassMasteryProgress;
}) {
	const states = masteryStepsOf(definition, mastery);
	const open = masteryOpenIndex(states);
	const fill = railFill(definition, mastery);
	const last = definition.steps.length - 1;
	return (
		<ol className="cm-track">
			{definition.steps.map((step, index) => {
				const entry = MASTERY_RANKS[index];
				const state = stepState(states[index]?.done ?? false, index, open);
				// The rail is drawn in two halves per rank: the half before its
				// plate (the end of the way here) and the half after it (the start
				// of the way to the next rank). The first rank's way starts at the
				// rail's own start, so its first half carries all of it.
				const arriving = fill[index] ?? 0;
				const leaving = fill[index + 1] ?? 0;
				const before = index === 0 ? arriving : Math.max(0, arriving * 2 - 1);
				const after = Math.min(1, leaving * 2);
				const shown = Math.min(states[index]?.progress ?? 0, step.goal);
				return (
					<li
						className="cm-step"
						data-last={index === last}
						data-state={state}
						key={step.task}
						style={
							{
								"--cm-after": percent(after),
								"--cm-before": percent(before),
							} as CSSProperties
						}
					>
						<span aria-hidden="true" className="cm-step__node">
							{entry?.numeral}
						</span>
						<div className="cm-step__card">
							<span className="cm-step__rank">
								{definition.label} {entry?.title}
							</span>
							<b className="cm-step__task">{step.task}</b>
							{state === "current" ? (
								<span className="cm-step__meter">
									<Meter max={step.goal} value={shown} />
									<small>
										{formatNumber(shown)} of {formatNumber(step.goal)}
									</small>
								</span>
							) : null}
							{state === "locked" ? (
								<span className="cm-step__lock">
									Opens after Rank {MASTERY_RANKS[index - 1]?.numeral}
								</span>
							) : null}
							<span className="cm-step__foot">
								<em className="cm-step__pay">
									{state === "done"
										? "Earned"
										: `+${formatNumber(entry?.xp ?? 0)} XP`}
								</em>
								{index === last ? (
									<span className="cm-step__title">
										<small>Final reward</small> {definition.label} Master title
										and nameplate
									</span>
								) : null}
							</span>
						</div>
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
	const total = MASTERY_RANKS.length;
	const master = mastery.rank >= total;
	const { best } = masteryMarks(definition, mastery);
	const earnedXp = masteryStepsOf(definition, mastery).reduce(
		(sum, state, index) =>
			state.done ? sum + (MASTERY_RANKS[index]?.xp ?? 0) : sum,
		0
	);
	return (
		<section
			aria-label={`${definition.label} mastery`}
			className="cm-panel"
			data-master={master}
		>
			<div className="cm-panel__head">
				<MasteryBadge classId={classId} rank={mastery.rank} />
				<div className="cm-panel__name">
					<p className="rn-eyebrow">{definition.label} mastery</p>
					<h3>
						{master ? `${definition.label} Master` : <RankLabel rank={best} />}
					</h3>
					<p className="cm-panel__pitch">
						{definition.pitch} Nothing counts on a server with cheats on.
					</p>
				</div>
				<dl className="cm-panel__tally">
					<div>
						<dt>Ranks</dt>
						<dd>
							<b>{Math.min(mastery.rank, total)}</b>
							<span> of {total}</span>
						</dd>
					</div>
					<div>
						<dt>XP paid</dt>
						<dd>
							<b>{formatNumber(earnedXp)}</b>
							<span> of {formatNumber(TRACK_XP)}</span>
						</dd>
					</div>
				</dl>
			</div>
			<MasteryTrack definition={definition} mastery={mastery} />
			<MasteryFinalReward classId={classId} master={master} />
		</section>
	);
}

/** One track at a glance: its best title, the contract that counts now and
 * how far along it is, or its final reward once every rank is done. */
export function MasteryCard({
	authenticated,
	children,
	definition,
	mastery,
	reward,
}: {
	authenticated: boolean;
	/** The emblem. */
	children: ReactNode;
	definition: MasteryTrackDefinition;
	mastery: ClassMasteryProgress;
	/** What Rank V gave, read after "Final reward:". */
	reward: ReactNode;
}) {
	const master = mastery.rank >= MASTERY_RANKS.length;
	const { best, next } = masteryMarks(definition, mastery);
	const step = next === -1 ? undefined : definition.steps[next];
	const title = masteryTitle(definition, best);
	return (
		<div className="cm-card" data-master={master}>
			{children}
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
							Rank {MASTERY_RANKS[next]?.numeral}
							{authenticated
								? `: ${formatNumber(Math.min(mastery.progress, step.goal))} / ${formatNumber(step.goal)}`
								: null}
						</small>
					</span>
				) : (
					<span className="cm-card__done">
						Every rank done. Final reward: {reward}
					</span>
				)}
			</span>
		</div>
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
	const allNine = `All nine: "${GRAND_MASTERY_TITLE}"`;
	return (
		<section aria-label="Class mastery" className="cm-board">
			<Rule note={authenticated ? allNine : null}>
				{authenticated ? `${masters} of 9 mastered` : allNine}
			</Rule>
			<GrandMasteryReward authenticated={authenticated} masters={masters} />
			<ul className="cm-grid">
				{all.map(({ definition, mastery }) => (
					<li key={definition.id}>
						<MasteryCard
							authenticated={authenticated}
							definition={definition}
							mastery={mastery}
							reward={`${definition.label} Master title and nameplate`}
						>
							<MasteryBadge
								classId={definition.id}
								rank={mastery.rank}
								size={60}
							/>
						</MasteryCard>
					</li>
				))}
			</ul>
		</section>
	);
}
