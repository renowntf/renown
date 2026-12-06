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

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useCosmeticCatalog } from "../cosmetics/catalog-store";
import { usePlayerLooks } from "../cosmetics/player-looks";
import type { CosmeticItem } from "../cosmetics/types";
import { tfLoadoutOf, useTfLoadouts } from "../portal/use-tf-loadouts";
import { useHonors } from "../use-honors";
import { NO_COLUMNS, useLineupCanvas } from "./lineup-canvas";
import { HeadTags } from "./lineup-heads";
import { InviteTaps, ReadyMarks } from "./lineup-marks";
import { standInRanks } from "./lineup-order";
import {
	ClassShape,
	columnKey,
	lineupColumns,
	spotOf,
	useWidth,
} from "./lineup-parts";
import { RankPlates } from "./lineup-plates";
import { FEET_GAP, useLineupSizes } from "./lineup-room";
import {
	LINEUP_MIN_COLUMN,
	lineupRanks,
	lobbyFrontCap,
	placeInRanks,
	rankScale,
} from "./lineup-rows";
import type { StageFigure } from "./lineup-stage";
import { columnDepth } from "./lineup-stage-sizes";
import type { LineupTaunt } from "./lineup-taunt";
import {
	LINEUP_MAX,
	LINEUP_SQUAD_MAX,
	type LineupMerc,
	type LineupOpenSlot,
} from "./lineup-types";

export * from "./lineup-types";

/** How long the lineup waits for the loadouts before it dresses in stock. */
const LOADOUT_WAIT_MS = 2500;
/** On the home lobby you stand this much taller than the squad around you. */
const HERO_SCALE = 1.34;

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
	// front merc or what someone wears changes, not on every poll. A merc
	// with no class yet stands in the class of their outline (lineup-parts.ts
	// lineupColumns), in full colour; only their tag and plate leave the
	// class unnamed.
	const figures: StageFigure[] = columns.flatMap((column, index) => {
		const place = places[index];
		if (column.kind !== "merc" || !place) {
			return [];
		}
		const { key, steamId } = column.merc;
		const forward = key === forwardKey;
		const classId = column.classId ?? column.shape;
		return [
			{
				classId,
				column: index,
				forward,
				loadout: (steamId && loadouts.get(steamId)?.classes[classId]) || [],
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
	const { canvasRef, drawn, mode, settled, stageRef, stageVersion } =
		useLineupCanvas({
			band,
			columns,
			figuresKey,
			loadoutsSettled,
			maxColumnPx,
			perRow,
			rankLiftPx,
			setRef,
			victory,
		});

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
												<ClassShape classId={column.shape} />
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
