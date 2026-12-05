"use client";

// The squad's loot, as TF2's Mann Up victory screen (Tour of Duty): a tab
// for each merc along the top, the merc standing on the left with the
// progress bar under it, and the loot on the right in rows of six, behind the
// ticket the run punched. Every slot starts as one of TF2's dynamite prize
// crates and bursts as in the game (tf_hud_mann_vs_machine_victory.cpp):
//
// - common: a comic word at 0.1 s, the crate smashes at 0.3 s;
// - rare: the fuse burns from 0.1 s, the crate bursts in gold at 2 s;
// - ultra rare: comic words and a sparkler from 0.3 s, the crate bursts at
//   3.3 s and the item stays in god rays.
//
// The tabs follow the reveal; a click on one shows that merc until the next
// merc's loot starts. Sounds and art are the game's own (assets/README.md).

import type {
	DebriefDrop,
	DebriefMerc,
	RunDebrief,
	TfClassLoadout,
} from "@renown/game-data";
import { debriefXpTotal } from "@renown/game-data";
import Image from "next/image";
import {
	type CSSProperties,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

import { playSound } from "../sound";
import { createLootFx, type LootFx } from "./mannup-fx";
import { MercStage } from "./merc-stage";
import { lookOf, OPEN_AT, quality, rarityOf } from "./run-debrief-looks";
import { type Step, sameStep, useCountUp } from "./run-debrief-reveal";
import { sentenceCase } from "@/lib/sentence-case";
import { CLASS_ICON_URLS, formatNumber } from "./shared";

const ART = "/assets/tf2/mannup";
/** No worn items: the merc in stock. */
const STOCK: TfClassLoadout = [];
/** A loot row holds six, as in the game. */
const ROW = 6;

const LootFxContext = createContext<LootFx | null>(null);

interface Group {
	label: string;
	note: string | null;
	source: DebriefDrop["source"];
	ticket: string;
}

function groupsOf(expedition: boolean, rolls: number): readonly Group[] {
	return [
		{
			label: expedition ? "Expedition loot" : "Mission loot",
			note: null,
			source: "run",
			ticket: "ticket-ripped",
		},
		{
			label: "Squad surplus",
			note:
				rolls > 0
					? `${rolls} bonus ${rolls === 1 ? "roll" : "rolls"} from objectives`
					: null,
			source: "goal",
			ticket: "surplus-ripped",
		},
		{
			label: "Completion bonus",
			note: null,
			source: "completion",
			ticket: "ticket",
		},
	];
}

/** Which merc the reveal is on, or null between mercs. */
function mercOf(step: Step | null): number | null {
	if (!step) {
		return null;
	}
	if (step.kind === "merc" || step.kind === "drop" || step.kind === "total") {
		return step.merc;
	}
	return null;
}

export function MannUpLoot({
	done,
	expedition,
	isShown,
	latest,
	order,
	pass,
	rolls,
}: {
	done: boolean;
	expedition: boolean;
	isShown: (step: Step) => boolean;
	latest: Step | null;
	order: readonly DebriefMerc[];
	pass: RunDebrief["pass"];
	rolls: number;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [fx, setFx] = useState<LootFx | null>(null);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) {
			return;
		}
		const made = createLootFx(canvas);
		setFx(made);
		return () => made?.dispose();
	}, []);

	const readerIndex = Math.max(
		0,
		order.findIndex((entry) => entry.you)
	);
	// The reveal's merc: the one playing, else the last one it reached; once
	// it ends, the reader.
	let reached = 0;
	order.forEach((_, index) => {
		if (isShown({ kind: "merc", merc: index })) {
			reached = index;
		}
	});
	const auto = done ? readerIndex : (mercOf(latest) ?? reached);
	// A merc picked by hand holds until the reveal moves to the next merc.
	const [picked, setPicked] = useState<{ during: number; tab: number } | null>(
		null
	);
	const active = picked && picked.during === auto ? picked.tab : auto;
	const pick = useCallback(
		(tab: number) => setPicked({ during: auto, tab }),
		[auto]
	);
	const merc = order[active];
	const groups = groupsOf(expedition, rolls);

	return (
		<LootFxContext.Provider value={fx}>
			<section aria-labelledby="mu-title" className="mu" data-done={done}>
				<h2 className="mu__title" id="mu-title">
					Squad loot
				</h2>
				<div className="mu__tabs" role="tablist">
					{order.map((entry, index) => (
						<MercTab
							active={index === active}
							done={isShown({ kind: "total", merc: index })}
							entry={entry}
							index={index}
							key={entry.playerId}
							onPick={pick}
							started={isShown({ kind: "merc", merc: index })}
						/>
					))}
				</div>
				{merc ? (
					<MercLoot
						groups={groups}
						isShown={isShown}
						key={merc.playerId}
						latest={latest}
						merc={merc}
						mercIndex={active}
						pass={merc.you ? pass : null}
					/>
				) : null}
				<canvas className="mu__fx" ref={canvasRef} />
			</section>
		</LootFxContext.Provider>
	);
}

/** One merc's tab: their avatar, else their class's icon, else an initial. */
function MercTab({
	active,
	done,
	entry,
	index,
	onPick,
	started,
}: {
	active: boolean;
	done: boolean;
	entry: DebriefMerc;
	index: number;
	onPick: (tab: number) => void;
	started: boolean;
}) {
	const click = useCallback(() => onPick(index), [onPick, index]);
	const src =
		entry.avatarUrl ??
		(entry.classId ? CLASS_ICON_URLS[entry.classId] : undefined);
	return (
		<button
			aria-controls="mu-panel"
			aria-label={`${entry.displayName}${entry.you ? ", you" : ""}`}
			aria-selected={active}
			className="mu-tab"
			data-done={done}
			data-sound="tab"
			data-started={started}
			data-you={entry.you}
			onClick={click}
			role="tab"
			type="button"
		>
			{src ? (
				<Image alt="" height={40} src={src} unoptimized width={40} />
			) : (
				<b>{entry.displayName.charAt(0)}</b>
			)}
		</button>
	);
}

function MercLoot({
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

type Phase = "closed" | "lit" | "open";

function LootSlot({
	drop,
	dropIndex,
	isShown,
	latest,
	mercIndex,
}: {
	drop: DebriefDrop;
	dropIndex: number;
	isShown: (step: Step) => boolean;
	latest: Step | null;
	mercIndex: number;
}) {
	const fx = useContext(LootFxContext);
	const ref = useRef<HTMLLIElement>(null);
	const step: Step = { drop: dropIndex, kind: "drop", merc: mercIndex };
	const shown = isShown(step);
	const playing = latest !== null && sameStep(latest, step);
	const rarity = rarityOf(drop);
	const look = lookOf(drop);
	const [phase, setPhase] = useState<Phase>("closed");
	// One of the game's five prize crates, the same one every time.
	const crate = ((mercIndex * 7 + dropIndex * 3) % 5) + 1;

	useEffect(() => {
		if (!playing) {
			return;
		}
		const el = ref.current;
		const timers: number[] = [];
		const at = (ms: number, run: () => void) => {
			timers.push(window.setTimeout(run, ms));
		};
		setPhase("lit");
		if (rarity === 0) {
			at(100, () => el && fx?.pow(el));
			at(OPEN_AT[0], () => {
				setPhase("open");
				playSound("mvm-smash");
				if (el) {
					fx?.explosion(el, 0.8);
				}
			});
		} else if (rarity === 1) {
			at(100, () => {
				playSound("mvm-smash-rare");
				if (el) {
					fx?.fuse(el, 1.9);
				}
			});
			at(OPEN_AT[1], () => {
				setPhase("open");
				if (el) {
					fx?.fireworkMid(el);
					fx?.explosion(el, 0.8);
				}
			});
		} else {
			at(300, () => {
				playSound("mvm-smash-ultra");
				if (el) {
					fx?.goldSeq(el, 3);
				}
			});
			at(OPEN_AT[2], () => {
				setPhase("open");
				if (el) {
					fx?.explosion(el, 1.2);
					fx?.fireworkMid(el);
				}
			});
		}
		return () => {
			for (const id of timers) {
				window.clearTimeout(id);
			}
		};
	}, [fx, playing, rarity]);

	// Shown without its turn playing (Show all, a tab opened later, reduced
	// motion): open at once.
	const open = shown && (!playing || phase === "open");
	const label = `${look.label}${drop.count > 1 ? ` x${drop.count}` : ""}`;
	return (
		<li
			aria-label={open ? label : "Unopened crate"}
			className="mu-slot"
			data-lit={playing && phase === "lit"}
			data-open={open}
			data-rarity={rarity}
			ref={ref}
			style={quality(look.tone)}
			title={open ? label : "Mann Co. crate"}
		>
			<Image
				alt=""
				className="mu-slot__crate"
				height={96}
				src={`${ART}/crate-${crate}.webp`}
				unoptimized
				width={96}
			/>
			{rarity === 2 ? (
				<span aria-hidden="true" className="mu-slot__rays" />
			) : null}
			<span className="mu-slot__item">
				<Image alt="" height={96} src={look.image} unoptimized width={96} />
				{drop.count > 1 ? (
					<i className="mu-slot__count">x{drop.count}</i>
				) : null}
			</span>
		</li>
	);
}
