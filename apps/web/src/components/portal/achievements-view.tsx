"use client";

// Achievements: one coin per feat, struck again in a better metal at each
// goal. The metals are TF2's campaign coin grades: Gravel, Bronze, Silver,
// Australium. Every number comes from what the portal already holds: career
// stats and the Collector's Book.

import type {
	AchievementDefinition,
	AchievementEmblem,
	AchievementSource,
	AchievementState,
	PortalSnapshot,
} from "@renown/game-data";
import {
	ACHIEVEMENT_CATEGORIES,
	ACHIEVEMENT_COIN_COUNT,
	ACHIEVEMENT_TIERS,
	ACHIEVEMENTS,
	achievementState,
	achievementTask,
	CASUAL_LEVEL_COUNT,
	CLASS_MASTERY,
	MASTERY_RANKS,
	MVM_MISSIONS,
	MVM_ROBOTS,
} from "@renown/game-data";
import { env } from "@renown/env/web";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useId,
	useState,
} from "react";

import { type RobotLogMap, useRobotLog } from "../use-robot-log";
import { masteryOf } from "./class-mastery";
import { buildCollectorBook, CollectorLevelCard } from "./collector-book";
import type { TokenInventory } from "./items-view";
import { AuthStrip, formatNumber, Meter, Rule } from "./shared";

const ROBOT_ICONS = "/assets/renown/robots";

/** The metal of each tier: light, mid and dark, for the coin's gradients. */
const METALS: Record<string, readonly [string, string, string]> = {
	australium: ["#fff1a8", "#e7b53b", "#9a6a14"],
	bronze: ["#f1b98a", "#b8693a", "#5f2f14"],
	gravel: ["#c9c4bb", "#8d877d", "#4c4842"],
	locked: ["#d8cfbb", "#b9ae99", "#8f8573"],
	silver: ["#f6f7f8", "#aeb4ba", "#5d646b"],
};

/** A goal in a few characters, for the ladder: 2.5M, 10k, 750. */
function short(value: number): string {
	if (value >= 1_000_000) {
		return `${Number((value / 1_000_000).toFixed(1))}M`;
	}
	if (value >= 10_000) {
		return `${Number((value / 1000).toFixed(1))}k`;
	}
	return formatNumber(value);
}

// ---------- The API's standing ----------

/** `GET /api/renown/achievements` (Engineering's achievement store): each
 * achievement's tier and value. Null until it answers, or on an older API. */
function useServedAchievements(
	authenticated: boolean
): ReadonlyMap<string, { tier: number; value: number }> | null {
	const [served, setServed] = useState<ReadonlyMap<
		string,
		{ tier: number; value: number }
	> | null>(null);
	useEffect(() => {
		if (!authenticated) {
			setServed(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL("/api/renown/achievements", env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => {
				const list = (answer as { achievements?: unknown } | null)
					?.achievements;
				if (!Array.isArray(list)) {
					return;
				}
				const map = new Map<string, { tier: number; value: number }>();
				for (const raw of list) {
					const entry = raw as Record<string, unknown> | null;
					if (
						entry &&
						typeof entry.id === "string" &&
						Number.isInteger(entry.tier) &&
						typeof entry.value === "number"
					) {
						map.set(entry.id, {
							tier: Math.max(-1, Math.min(3, entry.tier as number)),
							value: Math.max(0, entry.value),
						});
					}
				}
				setServed(map);
			})
			.catch(() => {
				// No answer: the site's own counting stands.
			});
		return () => controller.abort();
	}, [authenticated]);
	return served;
}

// ---------- Counting ----------

interface Counts {
	careerLevel: number;
	mapStamps: number;
	medals: number;
	missionsCleared: number;
	robotsLogged: number;
	spells: number;
}

function bookCounts(snapshot: PortalSnapshot, log: RobotLogMap | null): Counts {
	const cleared = new Set(
		snapshot.missionContracts
			.filter(
				(contract) =>
					contract.statKey === "missionsCompleted" &&
					contract.progress >= contract.goal
			)
			.map((contract) => contract.mission)
	);
	const stock = MVM_MISSIONS.filter((mission) => cleared.has(mission.id));
	return {
		careerLevel: snapshot.progression.careerLevel,
		mapStamps: new Set(stock.map((mission) => mission.mapId)).size,
		medals: snapshot.seasonContracts.filter(
			(contract) => contract.progress >= contract.goal
		).length,
		missionsCleared: stock.length,
		robotsLogged: MVM_ROBOTS.filter(
			(robot) =>
				log?.has(robot.id) ||
				robot.missions.some((m) => cleared.has(m.missionId))
		).length,
		spells: snapshot.profile.spellTokens.length,
	};
}

function valueOf(
	source: AchievementSource,
	snapshot: PortalSnapshot,
	counts: Counts
): number {
	switch (source.kind) {
		case "stat":
			return (snapshot.defaultStats[source.stat] ?? 0) / (source.scale ?? 1);
		case "career-level":
			return counts.careerLevel;
		case "map-stamps":
			return counts.mapStamps;
		case "medals":
			return counts.medals;
		case "missions-cleared":
			return counts.missionsCleared;
		case "robots-logged":
			return counts.robotsLogged;
		case "spells":
			return counts.spells;
		default:
			return 0;
	}
}

export function achievementStates(
	snapshot: PortalSnapshot,
	authenticated: boolean,
	log: RobotLogMap | null = null
): AchievementState[] {
	const counts = bookCounts(snapshot, log);
	return ACHIEVEMENTS.map((definition) =>
		achievementState(
			definition,
			authenticated ? valueOf(definition.source, snapshot, counts) : 0
		)
	);
}

// ---------- The coin ----------

/** A small mark for the few feats without a TF2 icon of their own. */
function Mark({ mark }: { mark: "book" | "clock" | "stamp" }) {
	if (mark === "clock") {
		return (
			<g fill="#2a2725">
				<path d="M44 14h12v6h-3v4h-6v-4h-3z" />
				<path
					clipRule="evenodd"
					d="M50 24a24 24 0 1 1 0 48 24 24 0 0 1 0-48zm0 7a17 17 0 1 0 0 34 17 17 0 0 0 0-34zm-3 4h6v14l7 7-4 4-9-9z"
					fillRule="evenodd"
				/>
			</g>
		);
	}
	if (mark === "book") {
		return (
			<g>
				<path d="M22 28c9-4 19-4 28 2v44c-9-6-19-6-28-2z" fill="#9c3229" />
				<path d="M78 28c-9-4-19-4-28 2v44c9-6 19-6 28-2z" fill="#b8383b" />
				<path d="M50 30v44" stroke="#2a2725" strokeWidth="3" />
				<path
					d="M28 38c6-2 12-2 17 1M28 46c6-2 12-2 17 1M55 39c5-3 11-3 17-1M55 47c5-3 11-3 17-1"
					fill="none"
					stroke="#f3e9cf"
					strokeLinecap="round"
					strokeWidth="2.5"
				/>
			</g>
		);
	}
	return (
		<g>
			<rect fill="#f6efd9" height="50" rx="2" width="42" x="29" y="25" />
			<rect fill="#5885a2" height="34" width="30" x="35" y="31" />
			<path d="M35 58l9-12 7 8 5-5 9 11v5H35z" fill="#395a70" />
			<circle cx="58" cy="39" fill="#e7b53b" r="4" />
			<path
				d="M29 25h42v50H29z"
				fill="none"
				stroke="#f6efd9"
				strokeDasharray="0 6.25"
				strokeLinecap="round"
				strokeWidth="5"
			/>
		</g>
	);
}

function Emblem({ emblem }: { emblem: AchievementEmblem }) {
	if (emblem.kind === "mark") {
		return <Mark mark={emblem.mark} />;
	}
	const src =
		emblem.kind === "robot" ? `${ROBOT_ICONS}/${emblem.icon}.png` : emblem.src;
	return (
		<image
			height="56"
			href={src}
			preserveAspectRatio="xMidYMid meet"
			width="56"
			x="22"
			y="22"
		/>
	);
}

/** One achievement's coin, in the metal of its tier. tier -1 is unstruck:
 * a blank of tan card with the emblem as a shadow. */
export function AchievementCoin({
	definition,
	size = 96,
	tier,
}: {
	definition: AchievementDefinition;
	size?: number;
	tier: number;
}) {
	const id = useId();
	const metalId = ACHIEVEMENT_TIERS[tier]?.id ?? "locked";
	const [light, mid, dark] = METALS[metalId] ?? METALS.locked;
	const struck = tier >= 0;
	return (
		<svg
			aria-hidden="true"
			className="ac-coin"
			data-tier={metalId}
			height={size}
			viewBox="0 0 100 100"
			width={size}
		>
			<defs>
				<linearGradient id={`${id}-rim`} x1="0" x2="1" y1="0" y2="1">
					<stop offset="0" stopColor={light} />
					<stop offset="0.55" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</linearGradient>
				<radialGradient cx="0.38" cy="0.3" id={`${id}-face`} r="0.8">
					<stop offset="0" stopColor={light} />
					<stop offset="0.6" stopColor={mid} />
					<stop offset="1" stopColor={dark} />
				</radialGradient>
				{metalId === "gravel" ? (
					<filter id={`${id}-grit`}>
						<feTurbulence
							baseFrequency="0.9"
							numOctaves="2"
							type="fractalNoise"
						/>
						<feColorMatrix values="0 0 0 0 0.2  0 0 0 0 0.19  0 0 0 0 0.17  0 0 0 0.55 0" />
						<feComposite in2="SourceGraphic" operator="in" />
					</filter>
				) : null}
				<clipPath id={`${id}-clip`}>
					<circle cx="50" cy="50" r="34" />
				</clipPath>
			</defs>

			{struck ? (
				<>
					{/* Reeded edge, then the rim, then the sunk face. */}
					<circle
						cx="50"
						cy="50"
						fill={dark}
						r="48"
						stroke={dark}
						strokeDasharray="1.6 1.4"
						strokeWidth="3"
					/>
					<circle cx="50" cy="50" fill={`url(#${id}-rim)`} r="45" />
					<circle cx="50" cy="50" fill={dark} opacity="0.55" r="37.5" />
					<circle cx="50" cy="50" fill={`url(#${id}-face)`} r="36" />
					{metalId === "gravel" ? (
						<circle
							cx="50"
							cy="50"
							fill="#000"
							filter={`url(#${id}-grit)`}
							r="45"
						/>
					) : null}
					{/* The emblem sits in a dark well so every metal reads. */}
					<circle cx="50" cy="50" fill="#2a2725" opacity="0.18" r="30" />
					<g clipPath={`url(#${id}-clip)`}>
						<Emblem emblem={definition.emblem} />
					</g>
					{/* Tier pips struck into the rim. */}
					{ACHIEVEMENT_TIERS.map((entry, index) => {
						const angle = ((index - 1.5) * 18 * Math.PI) / 180;
						return (
							<circle
								cx={50 + Math.sin(angle) * 41}
								cy={50 + Math.cos(angle) * 41}
								fill={index <= tier ? light : dark}
								key={entry.id}
								r="2.4"
								stroke={dark}
								strokeWidth="0.8"
							/>
						);
					})}
				</>
			) : (
				<>
					<circle
						cx="50"
						cy="50"
						fill="rgba(42,39,37,0.06)"
						r="45"
						stroke="rgba(42,39,37,0.32)"
						strokeDasharray="5 4"
						strokeWidth="2.5"
					/>
					<g
						clipPath={`url(#${id}-clip)`}
						opacity="0.22"
						style={{ filter: "brightness(0)" }}
					>
						<Emblem emblem={definition.emblem} />
					</g>
				</>
			)}
		</svg>
	);
}

// ---------- The screen ----------

function metalStyle(tier: number): CSSProperties {
	const metal =
		METALS[ACHIEVEMENT_TIERS[tier]?.id ?? "locked"] ?? METALS.locked;
	return { "--metal": metal[1], "--metal-dark": metal[2] } as CSSProperties;
}

function Card({ state }: { state: AchievementState }) {
	const { definition, next, tier, value } = state;
	const maxed = next === null;
	const current = ACHIEVEMENT_TIERS[tier];
	const upcoming = ACHIEVEMENT_TIERS[tier + 1];
	const goal = next ?? definition.goals[3];
	return (
		<li
			className="ac-card"
			data-maxed={maxed}
			data-tier={current?.id ?? "none"}
			style={metalStyle(tier)}
		>
			<span className="ac-card__coin">
				<AchievementCoin definition={definition} tier={tier} />
			</span>
			<span className="ac-card__text">
				<span className="ac-card__metal">
					{current ? current.label : "Not struck yet"}
				</span>
				<b>{definition.name}</b>
				<span className="ac-card__task">
					{maxed
						? `${achievementTask(definition, definition.goals[3])}. Every metal struck.`
						: `${achievementTask(definition, goal)} for ${upcoming?.label}.`}
				</span>
				<span className="ac-card__meter">
					<Meter max={goal} value={Math.min(value, goal)} />
					<small>
						{formatNumber(value)} / {formatNumber(goal)} {definition.unit}
					</small>
				</span>
				<ol aria-label="Tiers" className="ac-ladder">
					{ACHIEVEMENT_TIERS.map((entry, index) => (
						<li
							data-got={index <= tier}
							data-tier={entry.id}
							key={entry.id}
							title={`${entry.label}: ${achievementTask(definition, definition.goals[index] ?? 0)}, +${entry.xp} XP`}
						>
							<i aria-hidden="true" />
							<span>{short(definition.goals[index] ?? 0)}</span>
						</li>
					))}
				</ol>
				{maxed ? (
					<span className="ac-card__title">Title: {definition.title}</span>
				) : null}
			</span>
		</li>
	);
}

type Filter = "all" | "progress" | "struck";

/** Every level a merc has, side by side: career, season, collector, class
 * mastery and achievement coins. */
function LevelsStrip({
	authenticated,
	coins,
	inventory,
	log,
	snapshot,
}: {
	authenticated: boolean;
	coins: number;
	inventory: TokenInventory;
	log: RobotLogMap | null;
	snapshot: PortalSnapshot;
}) {
	const book = buildCollectorBook(snapshot, inventory, authenticated, log);
	const masters = CLASS_MASTERY.filter(
		(entry) =>
			masteryOf(snapshot, authenticated, entry.id).rank >= MASTERY_RANKS.length
	).length;
	const ranks = CLASS_MASTERY.reduce(
		(sum, entry) => sum + masteryOf(snapshot, authenticated, entry.id).rank,
		0
	);
	const career = authenticated ? snapshot.progression.careerLevel : 0;
	const season = authenticated ? snapshot.progression.seasonLevel : 0;
	const levels = [
		{
			id: "career",
			label: "Career level",
			line: `of ${CASUAL_LEVEL_COUNT}. Every bit of XP, every season.`,
			value: career,
		},
		{
			id: "season",
			label: "Season level",
			line: `${snapshot.season.label.split(" · ")[0]}. Resets each season.`,
			value: season,
		},
		{
			id: "mastery",
			label: "Class mastery",
			line: `${masters} of 9 classes mastered, ${ranks} of 45 ranks.`,
			value: ranks,
		},
		{
			id: "coins",
			label: "Achievement coins",
			line: `of ${ACHIEVEMENT_COIN_COUNT} struck.`,
			value: coins,
		},
	];
	return (
		<section aria-label="Your levels" className="lv">
			<CollectorLevelCard
				collected={book.collected}
				compact
				level={book.level}
				total={book.total}
			/>
			{levels.map((entry) => (
				<div className="lv-cell" data-level={entry.id} key={entry.id}>
					<span>{entry.label}</span>
					<b>{formatNumber(entry.value)}</b>
					<small>{entry.line}</small>
				</div>
			))}
		</section>
	);
}

export function AchievementsView({
	authenticated,
	inventory,
	showcase,
	snapshot,
}: {
	authenticated: boolean;
	inventory: TokenInventory;
	/** The profile showcase editor, shown under the levels. */
	showcase?: ReactNode;
	snapshot: PortalSnapshot;
}) {
	const [filter, setFilter] = useState<Filter>("all");
	const log = useRobotLog(authenticated);
	const served = useServedAchievements(authenticated);
	// The API's standing wins: a coin it struck is never lost, even when a
	// number drops. The site's own counting fills in until it answers.
	const states = achievementStates(snapshot, authenticated, log).map(
		(state) => {
			const entry = served?.get(state.definition.id);
			if (!entry) {
				return state;
			}
			const tier = Math.max(state.tier, entry.tier);
			const { goals } = state.definition;
			return {
				...state,
				next: tier >= goals.length - 1 ? null : (goals[tier + 1] ?? null),
				tier,
				value: Math.max(state.value, entry.value),
			};
		}
	);
	const coins = states.reduce((sum, state) => sum + state.tier + 1, 0);
	const byTier = ACHIEVEMENT_TIERS.map((entry, index) => ({
		...entry,
		count: states.filter((state) => state.tier >= index).length,
	}));
	const shown = (state: AchievementState) => {
		if (filter === "struck") {
			return state.tier >= 0;
		}
		if (filter === "progress") {
			return state.next !== null;
		}
		return true;
	};

	return (
		<section aria-label="Achievements" className="ac">
			{authenticated ? null : <AuthStrip what="strike your coins" />}
			<LevelsStrip
				authenticated={authenticated}
				coins={coins}
				inventory={inventory}
				log={log}
				snapshot={snapshot}
			/>
			{showcase}
			<header className="ac-head">
				<div>
					<p className="rn-eyebrow">Mann Co. service record</p>
					<h2>Achievements</h2>
					<p className="ac-head__blurb">
						Every feat is a coin. Reach its first goal and it is struck in
						Gravel, then in Bronze, Silver and Australium. Each metal pays XP,
						and an Australium coin also gives you its title.
					</p>
				</div>
				<div className="ac-head__tally">
					<p>
						<b>{coins}</b> of {ACHIEVEMENT_COIN_COUNT} coins struck
					</p>
					<Meter max={ACHIEVEMENT_COIN_COUNT} value={coins} />
					<ul className="ac-tiers">
						{byTier.map((entry, index) => (
							<li key={entry.id} style={metalStyle(index)}>
								<i aria-hidden="true" />
								<span>{entry.label}</span>
								<b>
									{entry.count}/{states.length}
								</b>
							</li>
						))}
					</ul>
				</div>
			</header>

			<div aria-label="Show" className="rn-picks ac-filter" role="tablist">
				{(
					[
						["all", "Everything"],
						["struck", "Struck"],
						["progress", "Still to go"],
					] as const
				).map(([id, label]) => (
					<button
						aria-selected={filter === id}
						className={filter === id ? "is-on" : ""}
						key={id}
						onClick={() => setFilter(id)}
						role="tab"
						type="button"
					>
						{label}
					</button>
				))}
			</div>

			{ACHIEVEMENT_CATEGORIES.map((category) => {
				const list = states.filter(
					(state) => state.definition.category === category.id && shown(state)
				);
				if (list.length === 0) {
					return null;
				}
				const all = states.filter(
					(state) => state.definition.category === category.id
				);
				return (
					<section
						aria-label={category.label}
						className="ac-group"
						key={category.id}
					>
						<Rule
							note={`${all.reduce((sum, state) => sum + state.tier + 1, 0)} of ${all.length * ACHIEVEMENT_TIERS.length} coins`}
						>
							{category.label}
						</Rule>
						<p className="ac-group__blurb">{category.blurb}</p>
						<ul className="ac-grid">
							{list.map((state) => (
								<Card key={state.definition.id} state={state} />
							))}
						</ul>
					</section>
				);
			})}
		</section>
	);
}
