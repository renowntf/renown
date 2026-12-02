"use client";

// The end screen of a run, in the manner of TF2's Mann vs. Machine loot
// screen: the squad's shared objectives are stamped one by one, the
// completion bonus is paid, then every merc's crates open in turn, with the
// reader last. It plays once by itself; "Show all" skips to the end.

import type {
	DebriefDrop,
	DebriefMerc,
	RunDebrief,
	RunSession,
} from "@renown/game-data";
import {
	debriefBonusRolls,
	debriefCompletionXp,
	debriefRevealOrder,
	debriefXpTotal,
	findMapById,
	MVM_MISSIONS,
	parseTradeItemId,
	TOKEN_TIERS,
} from "@renown/game-data";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { mapHeroImage, playerFacing } from "../playlist-data";
import type { SoundId } from "../sound";
import { playSound } from "../sound";
import {
	CLASS_ICON_URLS,
	DUCK_JOURNAL_IMAGE_URL,
	formatDuration,
	formatNumber,
	Glyph,
	SPELL_SHARD_IMAGE_URL,
	Stars,
	spellArt,
	tokenArt,
} from "./shared";

const DIFFICULTY_NAMES: Readonly<Record<string, string>> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
	nightmare: "Nightmare",
	normal: "Normal",
};

function sentenceCase(value: string): string {
	return value.charAt(0).toUpperCase() + value.slice(1);
}

interface DropLook {
	image: string;
	label: string;
	rare: boolean;
	sound: SoundId;
	tone: string;
}

/** What a drop is called, looks like and sounds like when its crate opens. */
function lookOf(drop: DebriefDrop): DropLook {
	if (drop.kind === "token" && drop.itemId) {
		const item = parseTradeItemId(drop.itemId);
		const tier = TOKEN_TIERS.find((entry) => entry.id === item?.tier);
		const rare = item?.tier === "commando" || item?.tier === "elite";
		return {
			image: tokenArt(item?.tokenKey ?? ""),
			label: item
				? `${sentenceCase(item.identity)} ${tier?.label ?? ""} token`
				: "Token",
			rare,
			sound: rare ? "item-medal" : "item-token",
			tone: tier?.color ?? "var(--q-normal)",
		};
	}
	if (drop.kind === "spell" && drop.itemId) {
		return {
			image: spellArt(drop.itemId),
			label: `${drop.itemId.split("_").map(sentenceCase).join(" ")} spell`,
			rare: true,
			sound: "item-medal",
			tone: "var(--q-unusual)",
		};
	}
	if (drop.kind === "shards") {
		return {
			image: SPELL_SHARD_IMAGE_URL,
			label: "Spell Shards",
			rare: false,
			sound: "item-pick",
			tone: "var(--q-genuine)",
		};
	}
	return {
		image: DUCK_JOURNAL_IMAGE_URL,
		label: drop.count === 1 ? "Duck" : "Ducks",
		rare: false,
		sound: "quack",
		tone: "var(--q-unique)",
	};
}

type Step =
	| { kind: "goal"; goal: number }
	| { kind: "completion" }
	| { kind: "merc"; merc: number }
	| { kind: "drop"; drop: number; merc: number }
	| { kind: "total"; merc: number }
	| { kind: "you" };

/** How long each step holds before the next, in milliseconds. */
function holdOf(
	step: Step,
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
) {
	switch (step.kind) {
		case "goal":
			return 700;
		case "completion":
			return 1000;
		case "merc":
			return 260;
		case "drop": {
			const drop = order[step.merc]?.drops[step.drop];
			return drop && lookOf(drop).rare ? 760 : 360;
		}
		case "total":
			return order[step.merc]?.you ? 900 : 380;
		default:
			return debrief.goals.length > 0 ? 300 : 0;
	}
}

function soundOf(
	step: Step,
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
): SoundId | null {
	switch (step.kind) {
		case "goal":
			return debrief.goals[step.goal]?.met ? "medal" : "locked";
		case "completion":
			return "xp";
		case "drop": {
			const drop = order[step.merc]?.drops[step.drop];
			return drop ? lookOf(drop).sound : null;
		}
		case "total":
			return order[step.merc]?.you ? "xp" : null;
		case "you":
			return debrief.pass &&
				debrief.pass.after.level > debrief.pass.before.level
				? "level-up"
				: null;
		default:
			return null;
	}
}

function buildSteps(
	debrief: RunDebrief,
	order: readonly DebriefMerc[]
): readonly Step[] {
	const steps: Step[] = debrief.goals.map((_, goal) => ({
		goal,
		kind: "goal",
	}));
	if (debrief.completion) {
		steps.push({ kind: "completion" });
	}
	order.forEach((merc, index) => {
		steps.push({ kind: "merc", merc: index });
		merc.drops.forEach((_, drop) => {
			steps.push({ drop, kind: "drop", merc: index });
		});
		steps.push({ kind: "total", merc: index });
	});
	steps.push({ kind: "you" });
	return steps;
}

function sameStep(a: Step, b: Step): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

function quality(tone: string): CSSProperties {
	return { "--quality": tone } as CSSProperties;
}

function prefersLessMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/** A number that counts up to its value once `run` turns true. */
function useCountUp(value: number, run: boolean, durationMs = 900): number {
	const [shown, setShown] = useState(0);
	useEffect(() => {
		if (!run) {
			setShown(0);
			return;
		}
		if (prefersLessMotion()) {
			setShown(value);
			return;
		}
		const start = performance.now();
		let frame = 0;
		const tick = (now: number) => {
			const t = Math.min(1, (now - start) / durationMs);
			setShown(Math.round(value * (1 - (1 - t) ** 3)));
			if (t < 1) {
				frame = requestAnimationFrame(tick);
			}
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [durationMs, run, value]);
	return shown;
}

/** The mission's name; for a route we do not know, the map's name. */
function missionName(run: RunSession, mapLabel: string): string {
	const known = MVM_MISSIONS.find(
		(mission) => mission.id === run.mission || mission.popfile === run.mission
	);
	if (known) {
		return known.name;
	}
	return /^mvm_/i.test(run.mission) ? mapLabel : playerFacing(run.mission);
}

export function RunDebriefView({
	debrief,
	run,
}: {
	debrief: RunDebrief;
	run: RunSession;
}) {
	const order = useMemo(() => debriefRevealOrder(debrief.squad), [debrief]);
	const steps = useMemo(() => buildSteps(debrief, order), [debrief, order]);
	const [shown, setShown] = useState(0);
	const done = shown >= steps.length;
	const timer = useRef<number | null>(null);

	// The reveal: one step at a time after the verdict stamp lands.
	useEffect(() => {
		if (prefersLessMotion()) {
			setShown(steps.length);
			return;
		}
		if (shown >= steps.length) {
			return;
		}
		const previous = steps[shown - 1];
		const wait =
			shown === 0 ? 1100 : previous ? holdOf(previous, debrief, order) : 300;
		timer.current = window.setTimeout(() => {
			const step = steps[shown];
			const sound = step ? soundOf(step, debrief, order) : null;
			if (sound) {
				playSound(sound);
			}
			setShown(shown + 1);
		}, wait);
		return () => {
			if (timer.current !== null) {
				window.clearTimeout(timer.current);
			}
		};
	}, [debrief, order, shown, steps]);

	function isShown(step: Step): boolean {
		const index = steps.findIndex((entry) => sameStep(entry, step));
		return index !== -1 && index < shown;
	}

	const won = run.completed;
	const mapLabel = findMapById(run.mapId)?.label ?? run.mapId;
	const difficulty = debrief.difficulty
		? DIFFICULTY_NAMES[debrief.difficulty]
		: null;
	const rolls = debriefBonusRolls(debrief);
	const completionXp = debriefCompletionXp(debrief);
	const reader = order.find((merc) => merc.you) ?? null;
	const lootSlots = Math.max(4, ...order.map((merc) => merc.drops.length));

	return (
		<section
			aria-label="Mission debrief"
			className="rn-paper db"
			data-done={done}
			data-result={won ? "won" : "lost"}
			data-testid="run-debrief"
		>
			<header className="db-head">
				<div className="db-head__shot">
					<div className="db-head__photo">
						<Image
							alt=""
							fill
							priority
							sizes="(max-width: 640px) 100vw, 360px"
							src={mapHeroImage(run.mapId)}
						/>
					</div>
					<span className="rn-stamp db-verdict">
						{won ? "Mission complete" : "Mission failed"}
					</span>
				</div>
				<div className="db-head__text">
					<p className="rn-eyebrow">
						Mann Co. after-action report ·{" "}
						{run.mode === "expedition" ? "Expedition" : "Mission"}
					</p>
					<h1>{missionName(run, mapLabel)}</h1>
					<p className="db-head__meta">
						{difficulty ? (
							<span className="db-diff" data-difficulty={debrief.difficulty}>
								{difficulty}
							</span>
						) : null}
						<span>{mapLabel}</span>
						<span>{formatDuration(run.durationSeconds)}</span>
						<span>Wave {run.wave}</span>
					</p>
					<div className="db-head__stars">
						<Stars stars={run.stars} />
						<b>{run.stars} of 5 stars</b>
					</div>
				</div>
				{done ? null : (
					<button
						className="rn-btn rn-btn--sm db-skip"
						data-sound="click"
						onClick={() => setShown(steps.length)}
						type="button"
					>
						Show all
					</button>
				)}
			</header>

			<div className="db-bonus">
				<section aria-labelledby="db-goals" className="db-goals">
					<div className="db-title">
						<h2 id="db-goals">Squad objectives</h2>
						<p>Each one the squad meets gives every merc one more loot roll.</p>
					</div>
					<ol>
						{debrief.goals.map((goal, index) => (
							<li
								className="db-goal"
								data-met={goal.met}
								data-shown={isShown({ goal: index, kind: "goal" })}
								key={goal.id}
							>
								<span aria-hidden="true" className="db-goal__mark">
									<Glyph name={goal.met ? "check" : "lock"} />
								</span>
								<span className="db-goal__words">
									<b>{goal.label}</b>
									<small>{goal.detail}</small>
									{goal.score ? <em>{goal.score}</em> : null}
								</span>
								<span className="db-goal__stamp">
									{goal.met ? "+1 roll" : "Missed"}
								</span>
							</li>
						))}
					</ol>
				</section>

				{debrief.completion ? (
					<section
						aria-label="Completion bonus"
						className="db-voucher"
						data-shown={isShown({ kind: "completion" })}
					>
						<p className="db-voucher__kicker">Completion bonus</p>
						<p className="db-voucher__what">
							{difficulty ?? "Mission"} clear, every merc
						</p>
						<p className="db-voucher__sum">
							<span>{formatNumber(debrief.completion.baseXp)} XP</span>
							{debrief.completion.multiplier > 1 ? (
								<span className="db-voucher__times">
									x{debrief.completion.multiplier}
								</span>
							) : null}
						</p>
						<p className="db-voucher__total">
							<b>{formatNumber(completionXp)}</b> XP
						</p>
						{debrief.firstClear ? (
							<span className="rn-stamp db-voucher__first">First clear</span>
						) : null}
						<span aria-hidden="true" className="db-voucher__punch" />
					</section>
				) : (
					<section aria-label="Completion bonus" className="db-voucher is-void">
						<p className="db-voucher__kicker">Completion bonus</p>
						<p className="db-voucher__what">Paid only on a clear</p>
						<p className="db-voucher__note">
							Goals the squad met still paid their rolls.
						</p>
					</section>
				)}
			</div>

			<section aria-labelledby="db-squad" className="db-squad">
				<div className="db-title">
					<h2 id="db-squad">Squad loot</h2>
					<p>
						{rolls > 0
							? `${rolls} bonus ${rolls === 1 ? "roll" : "rolls"} from objectives. `
							: ""}
						Robots drop tokens, objectives add rolls, and a clear pays the
						bonus.
					</p>
				</div>
				<ol className="db-rows">
					{order.map((merc, mercIndex) => (
						<MercRow
							isShown={isShown}
							key={merc.playerId}
							merc={merc}
							mercIndex={mercIndex}
							slots={lootSlots}
							debrief={debrief}
						/>
					))}
				</ol>
			</section>

			{reader ? (
				<YourTake
					debrief={debrief}
					reader={reader}
					shown={isShown({ kind: "you" })}
				/>
			) : null}
		</section>
	);
}

function MercRow({
	debrief,
	isShown,
	merc,
	mercIndex,
	slots,
}: {
	debrief: RunDebrief;
	isShown: (step: Step) => boolean;
	merc: DebriefMerc;
	mercIndex: number;
	slots: number;
}) {
	const total = debriefXpTotal(merc);
	const totalShown = isShown({ kind: "total", merc: mercIndex });
	const counted = useCountUp(total, totalShown, merc.you ? 900 : 500);
	const classIcon = merc.classId ? CLASS_ICON_URLS[merc.classId] : undefined;
	return (
		<li
			className="db-merc"
			data-shown={isShown({ kind: "merc", merc: mercIndex })}
			data-you={merc.you}
		>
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
					const open = isShown({
						drop: dropIndex,
						kind: "drop",
						merc: mercIndex,
					});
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
							<span aria-hidden="true" className="db-crate">
								<i />
							</span>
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

function YourTake({
	debrief,
	reader,
	shown,
}: {
	debrief: RunDebrief;
	reader: DebriefMerc;
	shown: boolean;
}) {
	const lines = [
		["Credits picked up", reader.xp.credits],
		["Stars", reader.xp.stars],
		["Completion bonus", reader.xp.completion],
		["Contracts finished", reader.xp.contracts],
		["Haul banked", reader.xp.haul],
	] as const;
	const pass = debrief.pass;
	const levelled = pass ? pass.after.level > pass.before.level : false;
	const fill = (level: { xp: number; xpForLevel: number }) =>
		({
			"--fill": `${Math.round((level.xp / level.xpForLevel) * 100)}%`,
		}) as CSSProperties;
	return (
		<footer className="db-you" data-shown={shown}>
			<div className="db-you__sum">
				<p className="rn-eyebrow">Your take</p>
				<dl>
					{lines
						.filter(([, value]) => value > 0)
						.map(([label, value]) => (
							<div key={label}>
								<dt>{label}</dt>
								<dd>{formatNumber(value)} XP</dd>
							</div>
						))}
					<div className="is-total">
						<dt>In all</dt>
						<dd>{formatNumber(debriefXpTotal(reader))} XP</dd>
					</div>
				</dl>
			</div>
			{pass ? (
				<div className="db-you__pass">
					<p className="db-you__level">
						Season pass <b>Lv {shown ? pass.after.level : pass.before.level}</b>
						{levelled ? (
							<span className="rn-stamp db-you__up">Level up</span>
						) : null}
					</p>
					<span
						aria-label={`Level ${pass.after.level}, ${formatNumber(pass.after.xp)} of ${formatNumber(pass.after.xpForLevel)} XP`}
						className="rn-xp db-you__meter"
						data-levelled={levelled}
						role="img"
						style={fill(shown ? pass.after : pass.before)}
					>
						<i />
					</span>
					<small>
						{formatNumber(pass.after.xpForLevel - pass.after.xp)} XP to level{" "}
						{pass.after.level + 1}
					</small>
				</div>
			) : null}
			<nav className="db-you__go">
				<Link className="rn-btn" data-sound="panel-open" href="/items">
					Open your backpack
				</Link>
				<Link className="rn-btn rn-btn--go" data-sound="panel-open" href="/">
					Back to Play
				</Link>
			</nav>
		</footer>
	);
}
