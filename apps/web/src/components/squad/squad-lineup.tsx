"use client";

// The squad lineup: every merc of a party, a queue or a finished run, side by
// side in a RED room in their own class model and their real TF2 loadout, the
// way TF2's loadout and its Mann vs. Machine victory screen stand the team up.
// Each merc stands on a painted spot on the floor with a plate in front of
// their feet (lineup-plates.tsx) that carries everything about them: avatar,
// name, title, honours, class, ready or away, the numbers and the MVP
// ribbon. A merc with no class yet stands as the real outline of a class
// (class-shapes.ts), at full height. An open slot is a steel plate on the
// floor, with a plus over it where you can invite (lineup-marks.tsx). On
// the home lobby the name is not at the feet: it hangs over the merc's head
// and moves with it (lineup-heads.tsx), unless the room is too low for that.
//
// The squad stands in one row. On the end screen a row too long for the
// screen scrolls sideways inside the room. On the home lobby (`hero`) you
// stand in the middle, taller, and the mercs who do not fit the front rank
// stand further behind, smaller and higher, in the gaps (lineup-rows.ts).
//
// One WebGL canvas draws every merc, never one per merc (browsers cap
// contexts). three.js loads only once the lineup is near the screen, it draws
// only while it is on screen, and it stops for good on unmount. With reduced
// motion every merc holds still. Without WebGL, or on a small or low-power
// device, the traced outlines stand in the same places.

import type { CSSProperties, ReactNode, RefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";
import { useCosmeticCatalog } from "../cosmetics/catalog-store";
import { usePlayerLooks } from "../cosmetics/player-looks";
import type { CosmeticItem } from "../cosmetics/types";
import { tfLoadoutOf, useTfLoadouts } from "../portal/use-tf-loadouts";
import { useHonors } from "../use-honors";
import { HeadTags } from "./lineup-heads";
import { InviteTaps, ReadyMarks } from "./lineup-marks";
import { useTallestPlate } from "./lineup-measure";
import { standInRanks } from "./lineup-order";
import {
	ClassShape,
	columnKey,
	lineupColumns,
	shapeLook,
	spotOf,
	useHeight,
	useWidth,
	wantsFlat,
} from "./lineup-parts";
import { RankPlates } from "./lineup-plates";
import {
	LINEUP_MIN_COLUMN,
	lineupRanks,
	lobbyColumnCap,
	lobbyFrontCap,
	placeInRanks,
	rankScale,
} from "./lineup-rows";
import {
	columnDepth,
	createLineupStage,
	type LineupStage,
	type StageFigure,
} from "./lineup-stage";
import { type LineupTaunt, useLineupTaunts } from "./lineup-taunt";
import {
	LINEUP_MAX,
	LINEUP_SQUAD_MAX,
	type LineupMerc,
	type LineupOpenSlot,
} from "./lineup-types";

export * from "./lineup-types";

/** The floor in front of each row, where the plates stand, in pixels: less
 * where the columns are narrow and the plates drop the class's name. */
const PLATE_BAND = {
	debrief: { compact: 128, full: 150 },
	party: { compact: 96, full: 116 },
} as const;
/** On the home lobby the names hang over the heads (lineup-heads.tsx), so
 * the floor in front of the feet holds only the painted spots. */
const HEAD_TAG_FLOOR = { compact: 48, full: 72 } as const;
/** Each rank behind stands this far over the name tags of the rank in
 * front, in pixels, so no tag covers a face. */
const HEAD_TAG_CLEARANCE = 12;
/** Under the tallest plate: the plates' bottom padding and a little air. */
const PLATE_CLEARANCE = 14;
/** From the top of that band to the mercs' feet. */
const FEET_GAP = 8;
/** How long the lineup waits for the loadouts before it dresses in stock. */
const LOADOUT_WAIT_MS = 2500;
/** The widest a column gets, on the home lobby and elsewhere, and under
 * what width its plate goes compact. */
const COLUMN_MAX_PX = { hero: 230, heroTall: 420, single: 200 } as const;
/** On the home lobby, the room a merc cannot stand in: the plates' floor
 * under the feet and the party's strip over the heads, in pixels. */
const LOBBY_FLOOR_PX = 220;
/** With the names over the heads, that room is the floor of the painted
 * spots (80), the party's strip (66) and what a tag stands off a head: its
 * tail, a hat and the "ready" check on its corner (34). Your own tag's
 * height comes on top; before it is measured, this. */
const OVERHEAD_ROOM_PX = 180;
const YOUR_TAG_USUAL_PX = 88;
/** A lobby lower than this keeps the plates at the feet: it cannot hold you
 * at the smallest size (lineup-rows.ts LOBBY_LEAST_COLUMN) with a tag over
 * your head under the party's strip. */
const OVERHEAD_MIN_ROOM_PX = 460;
const COMPACT_UNDER_PX = 124;
/** On the home lobby you stand this much taller than the squad around you. */
const HERO_SCALE = 1.34;

/** The floor in front of each row, in pixels. With the names over the heads
 * (overhead), only the room the painted spots need. Else the plates stand
 * there: the usual band, or more, so the tallest plate never covers a merc's
 * legs. */
function floorBand(
	overhead: boolean,
	debrief: boolean,
	compact: boolean,
	tallest: number
): number {
	const size = compact ? "compact" : "full";
	if (overhead) {
		return HEAD_TAG_FLOOR[size];
	}
	const usual = (debrief ? PLATE_BAND.debrief : PLATE_BAND.party)[size];
	return Math.max(usual, tallest > 0 ? tallest + PLATE_CLEARANCE : 0);
}

/** How much higher each rank behind stands for the name tags over the rank
 * in front, in pixels: nothing with the names on the floor, with one rank,
 * or before a tag is measured. */
function tagLift(overhead: boolean, ranks: number, tallest: number): number {
	return overhead && ranks > 1 && tallest > 0
		? tallest + HEAD_TAG_CLEARANCE
		: 0;
}

/**
 * How large the lineup stands in its room, and where the names go: the
 * column's width, the floor in front of the feet, and how much higher the
 * ranks behind stand.
 */
function useLineupSizes({
	debrief,
	hero,
	perRow,
	platesKey,
	ranks,
	sectionRef,
	setRef,
	width,
}: {
	debrief: boolean;
	hero: boolean;
	/** How many stand in the front rank. */
	perRow: number;
	/** Changes when the plates or the tags do: who stands where. */
	platesKey: string;
	/** How many ranks stand. */
	ranks: number;
	sectionRef: RefObject<HTMLElement | null>;
	setRef: RefObject<HTMLElement | null>;
	width: number;
}) {
	// The home lobby hangs each merc's name over their head, where it moves
	// with the head (lineup-heads.tsx). Elsewhere it is on the plate at their
	// feet, with the numbers of the run. So it is in a lobby too low to hold
	// you with a tag over your head (a phone, a narrow window, where the
	// sheet takes the height): there the mercs would have to stand at half
	// their size.
	const roomHeight = useHeight(sectionRef);
	const overhead =
		hero && !(roomHeight > 0 && roomHeight < OVERHEAD_MIN_ROOM_PX);
	// The tallest plate; over the heads, the tallest name tag of the front
	// rank (yours aside: you stand taller than the rank behind anyway).
	const tallest = useTallestPlate(
		setRef,
		platesKey,
		overhead ? ".sq-head.is-front:not(.is-forward) .sq-tag" : ".sq-plate"
	);
	// Each rank behind stands that much higher, clear of those tags.
	const rankLiftPx = tagLift(overhead, ranks, tallest);
	// Your own tag: the room keeps its height free over your head.
	const yourTag = useTallestPlate(
		setRef,
		overhead ? platesKey : "",
		".sq-head.is-forward .sq-tag"
	);
	const lobbyFloorPx = overhead
		? OVERHEAD_ROOM_PX + (yourTag || YOUR_TAG_USUAL_PX)
		: LOBBY_FLOOR_PX;

	// On the home lobby a few mercs grow to fill a tall room, and get
	// smaller only as more join (lineup-rows.ts lobbyColumnCap).
	const maxColumnPx = hero
		? lobbyColumnCap(
				roomHeight,
				ranks,
				lobbyFloorPx + rankLiftPx * (ranks - 1),
				COLUMN_MAX_PX.hero,
				COLUMN_MAX_PX.heroTall,
				overhead ? lobbyFloorPx : undefined
			)
		: COLUMN_MAX_PX.single;
	// A column is as wide as the row allows. Off the lobby it never goes under
	// LINEUP_MIN_COLUMN: the row gets wider than the room and scrolls.
	const fitPx =
		width > 0 ? Math.min(width / (perRow + 0.6), maxColumnPx) : maxColumnPx;
	const columnPx = hero ? fitPx : Math.max(LINEUP_MIN_COLUMN, fitPx);
	const compact = columnPx < COMPACT_UNDER_PX;
	const band = floorBand(overhead, debrief, compact, tallest);
	return {
		band,
		columnPx,
		compact,
		maxColumnPx,
		overhead,
		rankLiftPx,
		roomHeight,
	};
}

const NO_COLUMNS: ReadonlySet<number> = new Set();
const NO_ITEMS: readonly CosmeticItem[] = [];

export function SquadLineup({
	caption,
	celebrate = false,
	className,
	hero = false,
	label,
	mercs,
	open = [],
	variant,
	victory = null,
}: {
	/** A line over the room: "Searching 1:24", "4 of 6 mercs". */
	caption?: ReactNode;
	/** A won run: the merc in front plays the proud pose when undressed. */
	celebrate?: boolean;
	className?: string;
	/** The home lobby: you stand in the middle, a step forward and taller,
	 * with the squad on both sides. */
	hero?: boolean;
	/** What the lineup is, for screen readers: "Your party". */
	label: string;
	mercs: readonly LineupMerc[];
	/** Empty places after the mercs: six in all, or ten for a Big Squad. */
	open?: readonly LineupOpenSlot[];
	variant: "party" | "lobby" | "debrief";
	/** A won run: this merc plays its victory taunt once, as soon as it
	 * stands on the stage. */
	victory?: LineupTaunt | null;
}) {
	// A Big Squad party (7 to 10 mercs) stands all ten places, as the end
	// screen does.
	const max =
		variant === "debrief" || mercs.length + open.length > LINEUP_MAX
			? LINEUP_SQUAD_MAX
			: LINEUP_MAX;
	const squad = useMemo(
		() => lineupColumns(mercs, open, max),
		[mercs, open, max]
	);

	// The ranks at this width, front first: one row, or on the home lobby
	// as many as stand in front and the rest behind. Then who stands where.
	const sectionRef = useRef<HTMLElement>(null);
	const width = useWidth(sectionRef);
	const count = squad.length;
	const cap = hero ? lobbyFrontCap(width) : count;
	const ranksKey = lineupRanks(count, cap, hero).join(",");
	const ranks = useMemo(() => ranksKey.split(",").map(Number), [ranksKey]);
	const perRow = ranks[0] ?? 1;
	const places = useMemo(() => placeInRanks(ranks, hero), [ranks, hero]);
	const columns = useMemo(() => {
		if (!hero) {
			return squad;
		}
		const you = squad.findIndex(
			(column) => column.kind === "merc" && column.merc.you
		);
		return standInRanks(squad, Math.max(0, you), ranks);
	}, [squad, hero, ranks]);

	// The merc a step forward: on the home lobby you; else the MVP, else the
	// party leader.
	const forwardKey = useMemo(() => {
		const people = columns.flatMap((column) =>
			column.kind === "merc" ? [column.merc] : []
		);
		return (
			(hero ? people.find((merc) => merc.you)?.key : undefined) ??
			people.find((merc) => merc.mvp)?.key ??
			people.find((merc) => merc.leader)?.key ??
			null
		);
	}, [columns, hero]);

	// The loadouts, by Steam id. The lineup waits for them (a little) before
	// it dresses anyone, so nobody stands in stock and then changes.
	const steamIdsKey = mercs
		.slice(0, max)
		.map((merc) => merc.steamId ?? "")
		.filter(Boolean)
		.join(",");
	const steamIds = useMemo(
		() => (steamIdsKey ? steamIdsKey.split(",") : []),
		[steamIdsKey]
	);
	const loadouts = useTfLoadouts(steamIds);
	const [settledKey, setSettledKey] = useState<string | null>(null);
	useEffect(() => {
		let live = true;
		const done = () => {
			if (live) {
				setSettledKey(steamIdsKey);
			}
		};
		if (!steamIdsKey) {
			done();
			return;
		}
		const timer = window.setTimeout(done, LOADOUT_WAIT_MS);
		// The same fetches useTfLoadouts makes, cached once a page.
		Promise.all(steamIdsKey.split(",").map(tfLoadoutOf)).then(done);
		return () => {
			live = false;
			window.clearTimeout(timer);
		};
	}, [steamIdsKey]);
	const loadoutsSettled = settledKey === steamIdsKey;

	// What the stage stands up. It rebuilds only when a class, a place, the
	// front merc or what someone wears changes, not on every poll.
	const figures: StageFigure[] = columns.flatMap((column, index) => {
		const place = places[index];
		if (column.kind !== "merc" || !column.classId || !place) {
			return [];
		}
		const { key, steamId } = column.merc;
		const forward = key === forwardKey;
		return [
			{
				classId: column.classId,
				column: index,
				forward,
				loadout:
					(steamId && loadouts.get(steamId)?.classes[column.classId]) || [],
				nudge: place.nudge,
				pose: celebrate && forward ? "proud" : "idle",
				row: place.rank,
				rowSize: place.size,
				scale: hero && forward ? HERO_SCALE : 1,
				spot: place.spot,
			},
		];
	});
	const figuresKey = JSON.stringify(figures);

	const setRef = useRef<HTMLDivElement>(null);
	const {
		band,
		columnPx,
		compact,
		maxColumnPx,
		overhead,
		rankLiftPx,
		roomHeight,
	} = useLineupSizes({
		debrief: variant === "debrief",
		hero,
		platesKey: `${columns.map(columnKey).join(",")}|${ranksKey}`,
		ranks: ranks.length,
		perRow,
		sectionRef,
		setRef,
		width,
	});
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const stageRef = useRef<LineupStage | null>(null);
	const [mode, setMode] = useState<"wait" | "3d" | "flat">("wait");
	const [stageVersion, setStageVersion] = useState(0);
	const [drawn, setDrawn] = useState<ReadonlySet<number>>(NO_COLUMNS);
	// Whether the stage has finished drawing the mercs it was given. Until
	// then a merc's place stays empty; only a model that could not be drawn
	// shows its class outline.
	const [settled, setSettled] = useState(false);

	// Decide, and start three.js only once the lineup comes near the screen.
	useEffect(() => {
		const set = setRef.current;
		if (!set) {
			return;
		}
		if (wantsFlat()) {
			setMode("flat");
			return;
		}
		const watch = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					watch.disconnect();
					setMode("3d");
				}
			},
			{ rootMargin: "200px" }
		);
		watch.observe(set);
		return () => watch.disconnect();
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (mode !== "3d" || !canvas) {
			return;
		}
		let cancelled = false;
		const reducedMotion = prefersReducedMotion();
		createLineupStage(canvas, reducedMotion)
			.then((stage) => {
				if (cancelled) {
					stage.dispose();
					return;
				}
				stageRef.current = stage;
				setStageVersion((version) => version + 1);
			})
			.catch(() => {
				if (!cancelled) {
					setMode("flat");
				}
			});
		return () => {
			cancelled = true;
			stageRef.current?.dispose();
			stageRef.current = null;
		};
	}, [mode]);

	useEffect(() => {
		const stage = stageRef.current;
		if (!stage || stageVersion === 0 || !loadoutsSettled) {
			return;
		}
		let live = true;
		setSettled(false);
		stage
			.setFigures(JSON.parse(figuresKey) as StageFigure[], {
				feetPx: band + FEET_GAP,
				maxColumnPx,
				perRow,
				rankLiftPx,
			})
			.then((done) => {
				if (live) {
					setDrawn(new Set(done));
					setSettled(true);
				}
			})
			.catch(() => {
				if (live) {
					setDrawn(NO_COLUMNS);
					setSettled(true);
				}
			});
		return () => {
			live = false;
		};
	}, [
		stageVersion,
		figuresKey,
		perRow,
		maxColumnPx,
		band,
		rankLiftPx,
		loadoutsSettled,
	]);

	// A taunt started for one of these mercs plays on their model.
	useLineupTaunts((taunt) => {
		const column = columns.findIndex(
			(entry) => entry.kind === "merc" && entry.merc.key === taunt.mercKey
		);
		if (column >= 0) {
			void stageRef.current?.playTaunt(column, taunt);
		}
	});

	// The victory taunt: once, when its merc has been drawn.
	const victoryPlayed = useRef(false);
	useEffect(() => {
		if (!victory || victoryPlayed.current) {
			return;
		}
		const column = columns.findIndex(
			(entry) => entry.kind === "merc" && entry.merc.key === victory.mercKey
		);
		if (column >= 0 && drawn.has(column)) {
			victoryPlayed.current = true;
			void stageRef.current?.playTaunt(column, victory);
		}
	}, [victory, drawn, columns]);

	const equipped = usePlayerLooks(steamIds);
	const catalogAnswer = useCosmeticCatalog();
	const catalog =
		catalogAnswer.status === "ready" ? catalogAnswer.data : NO_ITEMS;
	const honors = useHonors();

	const shown = mode === "3d" ? drawn : NO_COLUMNS;
	const style = {
		"--sq-band": `${band}px`,
		"--sq-colmax": `${maxColumnPx}px`,
		"--sq-gap": `${FEET_GAP}px`,
		"--sq-hero": hero ? HERO_SCALE : 1,
		"--sq-lift": `${rankLiftPx}px`,
		"--sq-mincol": `${hero ? 0 : LINEUP_MIN_COLUMN}px`,
		"--sq-n": Math.max(1, perRow),
	} as CSSProperties;

	// Each rank's columns with their index in the lineup, the rank furthest
	// back first, so the ranks in front are drawn over it.
	let start = 0;
	const rankColumns = ranks
		.map((size, rank) => {
			const slice = columns
				.slice(start, start + size)
				.map((column, offset) => ({ column, index: start + offset }));
			start += size;
			return { rank, slice };
		})
		.reverse();

	return (
		<section
			aria-label={label}
			className={`sq sq--${variant} ${hero ? "sq--hero" : ""} ${className ?? ""}`}
			data-mode={mode}
			data-settled={mode === "flat" || settled}
			data-names={overhead ? "heads" : "feet"}
			data-ranks={ranksKey}
			data-size={compact ? "wide" : "team"}
			ref={sectionRef}
		>
			{caption ? <p className="sq__caption">{caption}</p> : null}
			<div className="sq__stage" style={style}>
				<div className="sq__set" ref={setRef}>
					{rankColumns.map(({ rank, slice: row }) => (
						<div
							className={`sq__row ${rank === 0 ? "is-front" : "is-behind"}`}
							key={rank}
							style={
								{
									"--sq-k": row.length,
									"--sq-r": rank,
									"--sq-s": rankScale(rank),
								} as CSSProperties
							}
						>
							{rank === 0 ? (
								<div aria-hidden="true" className="sq__floor" />
							) : null}
							<ol aria-hidden="true" className="sq__figures">
								{row.map(({ column, index }) => {
									const forward =
										column.kind === "merc" && column.merc.key === forwardKey;
									return (
										<li
											className={`sq-fig ${forward ? "is-forward" : ""}`}
											data-drawn={shown.has(index)}
											key={columnKey(column)}
											style={
												{
													"--sq-nx": places[index]?.nudge ?? 0,
													"--sq-z": columnDepth(
														places[index]?.spot ?? 0,
														forward
													),
												} as CSSProperties
											}
										>
											<span className={`sq-spot is-${spotOf(column)}`} />
											{/* An open slot is its plate alone: nobody stands
											    there yet. */}
											{column.kind === "merc" ? (
												<ClassShape
													classId={column.shape}
													look={shapeLook(column)}
												/>
											) : null}
										</li>
									);
								})}
							</ol>
							{overhead ? null : (
								<RankPlates
									catalog={catalog}
									compact={compact || rank > 0}
									equipped={equipped}
									honors={honors}
									places={places}
									row={row}
								/>
							)}
						</div>
					))}
					{mode === "3d" ? (
						// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
						<canvas aria-hidden="true" className="sq__canvas" ref={canvasRef} />
					) : null}
					{/* Not before the room is measured: a tag has no head to hang
					    over yet, and a phone would show its tags for a moment. */}
					{overhead && roomHeight > 0 ? (
						<HeadTags
							catalog={catalog}
							columns={columns}
							compact={compact}
							drawn={shown}
							equipped={equipped}
							forwardKey={forwardKey}
							hero={HERO_SCALE}
							honors={honors}
							places={places}
							room={{
								column: columnPx,
								feet: band + FEET_GAP,
								height: roomHeight,
								rankLift: rankLiftPx,
								width,
							}}
							stageRef={stageRef}
							stageVersion={stageVersion}
						/>
					) : null}
					{overhead ? null : (
						<ReadyMarks
							forwardKey={forwardKey}
							places={places}
							rows={rankColumns}
						/>
					)}
					<InviteTaps places={places} rows={rankColumns} />
				</div>
			</div>
		</section>
	);
}
