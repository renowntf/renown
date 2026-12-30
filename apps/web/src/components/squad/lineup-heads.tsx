"use client";

// The name tags of the home lobby: one over each merc's head, moving with
// the head as the merc breathes or taunts (owner, 4 Dec 2026: the plates at
// the feet were to go over the heads and follow them). A tag carries what
// the plate at the feet did, less the class, which the model shows: avatar
// and name in their paint, their title, away or queued,
// and in a party the merc's menu (promote, kick, leave). The green check
// of a party member who is in the server rides the tag's corner.
//
// The stage tells where each head is on every frame it draws
// (lineup-stage.ts onHeads). Until a model stands, and with no WebGL, a tag
// hangs where the head of the traced outline is. Tags that would cover each
// other move apart (lineup-head-layout.ts): a little to the side, or up with
// a longer tail. The end screen keeps its plates on the floor
// (lineup-plates.tsx), and so does a lobby too low for tags (a phone).
//
// An open slot is a plate on the floor with nobody on it, so it has no tag.
// Only an invite still out has one ("Invited", with its menu), over its
// plate at the height the Invite plus floats at.

import { levelClassLabel } from "@renown/game-data";
import { type RefObject, useCallback, useEffect, useRef } from "react";

import type { usePlayerLooks } from "../cosmetics/player-looks";
import type { CosmeticItem } from "../cosmetics/types";
import { type Column, columnKey } from "./lineup-columns";
import {
	BIG_SQUAD_RULES,
	type HeadPlace,
	type HeadRoom,
	hangTags,
	PLAIN_RULES,
	restingHead,
	slideInside,
	standingHead,
	TAG_GAP,
	type TagBox,
} from "./lineup-head-layout";
import { isArrived } from "./lineup-marks";
import { plateLook } from "./lineup-parts";
import type { LineupPlace } from "./lineup-rows";
import {
	CLASS_HEIGHTS,
	columnDepth,
	FORWARD_SCALE,
	type LineupStage,
	MERC_HEIGHT,
	type StageHead,
	TILT_SIN,
} from "./lineup-stage-sizes";
import { avatarSize, HeadSpot, InvitedTag, MercTag } from "./lineup-tags";

import "../../styles/squad-heads.css";

/** How high over its plate an invite's tag hangs, in columns: where the
 * Invite plus floats (squad-invite.css .sq-invite__plus). */
const OPEN_TAG_HEIGHT = 0.6;

/** What a tag needs to find its head: the stage's answer, or the outline's. */
interface Spot {
	forward: boolean;
	place: HeadPlace;
}

/** A head that moves more than this between two frames, in pixels, was
 * stood somewhere else (a resize, a new squad): it did not breathe there. */
const HEAD_JUMP = 4;

/** Under this column width, in pixels, everyone but you has a small tag. */
const SMALL_TAG_UNDER_PX = 170;

/** From this many mercs on (Big Squad), everyone else's tag is one line, the
 * avatar and the name, and the tags keep further apart (designer, 12 Dec
 * 2026: at 7 to 10 mercs the tags ran into each other). */
const BIG_SQUAD_TAGS = 7;

/** True for a head that is new, was stood somewhere else or changed hats
 * since the frame before: the tags have to be stacked again. Breathing moves a head far less than this in a frame. */
function stoodElsewhere(was: StageHead | undefined, head: StageHead): boolean {
	if (!was) {
		return true;
	}
	return (
		Math.abs(was.x - head.x) > HEAD_JUMP ||
		Math.abs(was.y - head.y) > HEAD_JUMP ||
		Math.abs(was.crown - head.crown) > 1
	);
}

/** Whole device pixels, so the type stays sharp while the tag moves. */
function snap(value: number): number {
	const ratio =
		typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
	return Math.round(value * ratio) / ratio;
}

function putAt(node: HTMLElement, x: number, y: number) {
	node.style.transform = `translate3d(${snap(x)}px, ${snap(y)}px, 0)`;
	node.dataset.placed = "true";
}

/** The points of the layer, by the place each stands for. */
function pointsOf(layer: HTMLElement | null): Map<number, HTMLElement> {
	const points = new Map<number, HTMLElement>();
	for (const node of layer?.querySelectorAll<HTMLElement>(".sq-head") ?? []) {
		points.set(Number(node.dataset.column), node);
	}
	return points;
}

/** A tag as it was last hung: what its slide is worked out from while its
 * head moves. */
interface HungTag {
	/** The slide it has now, as `slide` or less far out. */
	now: number;
	/** From its head to the middle of its box. */
	off: number;
	/** The slide it was stacked with. */
	slide: number;
	width: number;
}

/** Keeps a tag inside the room while a taunt takes its head to the edge. */
function followInside(
	node: HTMLElement,
	tag: HungTag | undefined,
	x: number,
	width: number
) {
	if (!tag) {
		return;
	}
	const box = { width: tag.width, x: snap(x) + tag.off };
	const slide = slideInside(box, tag.slide, width);
	if (slide !== tag.now) {
		tag.now = slide;
		node.style.setProperty("--sq-slide", `${slide}px`);
	}
}

interface InvitePlus {
	box: TagBox;
	node: HTMLElement;
}

/** The plus of each empty place you can invite into (lineup-marks.tsx), in
 * the tags' own pixels, where it stands with nothing in its way. It is
 * stacked with the tags, after them: no tag covers it, and it is the plus
 * that moves, not a merc's name. */
function invitePluses(layer: HTMLElement | null): InvitePlus[] {
	const room = layer?.parentElement;
	if (!(layer && room)) {
		return [];
	}
	const origin = layer.getBoundingClientRect();
	const pluses: InvitePlus[] = [];
	for (const node of room.querySelectorAll<HTMLElement>(".sq-invite__plus")) {
		const at = node.getBoundingClientRect();
		if (at.width === 0) {
			continue;
		}
		const step = Number.parseFloat(node.style.getPropertyValue("--sq-step"));
		const slide = Number.parseFloat(node.style.getPropertyValue("--sq-slide"));
		pluses.push({
			box: {
				height: at.height,
				key: -1 - pluses.length,
				width: at.width,
				x: (at.left + at.right) / 2 - origin.left - (slide || 0),
				y: at.bottom - origin.top + (step || 0) + TAG_GAP,
			},
			node,
		});
	}
	return pluses;
}

/** A tag's box, and where its head is from the room's left. */
interface HeadBox extends TagBox {
	head: number;
}

/** A tag's box for stacking, hung over a head at `x`, `y`: the tag and the
 * green check that stands out of its corner. Null for a tag put away. */
function boxOf(
	node: HTMLElement,
	key: number,
	x: number,
	y: number
): HeadBox | null {
	const tag = node.querySelector<HTMLElement>(".sq-tag");
	if (!tag || tag.offsetWidth === 0) {
		return null;
	}
	const check = tag.querySelector<HTMLElement>(".sq-tag__ready");
	const out = check
		? Math.max(0, check.offsetLeft + check.offsetWidth - tag.clientWidth)
		: 0;
	const over = check ? Math.max(0, -check.offsetTop) : 0;
	return {
		head: x,
		height: tag.offsetHeight + over,
		key,
		width: tag.offsetWidth + out,
		x: x + out / 2,
		y,
	};
}

/** Stacks the tags and tells each point how far its tag slides and steps
 * (squad-heads.css --sq-slide, --sq-step), and which tags lie over which
 * (--sq-z): the lower a tag hangs on the screen, the nearer the front, so the
 * long tail of a tag higher up passes behind it, not over its name. Gives
 * each tag as it hangs now, by the place it stands for. */
function shiftTags(
	points: ReadonlyMap<number, HTMLElement>,
	tags: (HeadBox & { rank: number })[],
	yours: HeadBox | null,
	pluses: readonly InvitePlus[],
	big: boolean,
	width: number
): Map<number, HungTag> {
	// The ranks from the front, each from the left, then the Invite pluses.
	tags.sort((a, b) => a.rank - b.rank || a.key - b.key);
	const shifts = hangTags(
		[...tags, ...pluses.map((plus) => plus.box)],
		yours,
		[],
		{ ...(big ? BIG_SQUAD_RULES : PLAIN_RULES), width }
	);
	const boxes = [...tags, ...(yours ? [yours] : [])];
	const bottoms = boxes
		.map((box) => ({
			bottom: box.y - (shifts.get(box.key)?.step ?? 0),
			key: box.key,
		}))
		.sort((a, b) => a.bottom - b.bottom || a.key - b.key);
	const layer = new Map(bottoms.map((tag, index) => [tag.key, index + 1]));
	const move = (node: HTMLElement, key: number) => {
		const shift = shifts.get(key);
		node.style.setProperty("--sq-step", `${shift?.step ?? 0}px`);
		node.style.setProperty("--sq-slide", `${shift?.slide ?? 0}px`);
	};
	for (const [index, node] of points) {
		move(node, index);
		node.style.setProperty("--sq-z", String(layer.get(index) ?? 0));
	}
	for (const plus of pluses) {
		move(plus.node, plus.box.key);
	}
	return new Map(
		boxes.map((box) => {
			const slide = shifts.get(box.key)?.slide ?? 0;
			const off = box.x - box.head;
			return [box.key, { now: slide, off, slide, width: box.width }];
		})
	);
}

export function HeadTags({
	catalog,
	columns,
	compact,
	drawn,
	equipped,
	forwardKey,
	hero,
	places,
	room,
	stageRef,
	stageVersion,
}: {
	catalog: readonly CosmeticItem[];
	/** The lineup's places, as it stands them. */
	columns: readonly Column[];
	/** Narrow columns: every tag is a small one. */
	compact: boolean;
	/** The places whose model stands on the stage. */
	drawn: ReadonlySet<number>;
	equipped: ReturnType<typeof usePlayerLooks>;
	forwardKey: string | null;
	/** How much taller the merc in front stands (squad-lineup HERO_SCALE). */
	hero: number;
	places: readonly LineupPlace[];
	room: HeadRoom;
	stageRef: RefObject<LineupStage | null>;
	/** Changes when the stage does. */
	stageVersion: number;
}) {
	const layer = useRef<HTMLOListElement>(null);
	/** The points by place, as of the last time the tags were hung. */
	const nodes = useRef(new Map<number, HTMLElement>());
	/** The tags by place, as of then too. */
	const hung = useRef(new Map<number, HungTag>());
	/** The head each tag is stacked by, by place (restingHead). */
	const rest = useRef(new Map<number, StageHead>());

	const spots: (Spot | null)[] = columns.map((column, index) => {
		const place = places[index];
		if (!place) {
			return null;
		}
		const forward = column.kind === "merc" && column.merc.key === forwardKey;
		return {
			forward,
			place: {
				across: place.spot - (place.size - 1) / 2 + place.nudge,
				drop: columnDepth(place.spot, forward) * TILT_SIN,
				rank: place.rank,
				tall:
					column.kind === "open"
						? OPEN_TAG_HEIGHT
						: MERC_HEIGHT *
							(CLASS_HEIGHTS[column.shape] ?? 1) *
							(forward ? FORWARD_SCALE * hero : 1),
			},
		};
	});
	const mercCount = columns.filter((column) => column.kind === "merc").length;
	const big = mercCount >= BIG_SQUAD_TAGS;
	// What the frame listener reads: always the latest render's.
	const now = useRef({ big, drawn, room, spots });
	now.current = { big, drawn, room, spots };

	/** Hangs every tag over its head and stacks the ones in each other's
	 * way. Runs when the lineup, the room or a tag's size changes, not on
	 * every frame: a tag does not jump about while a merc taunts. */
	const settle = useCallback(() => {
		const { big: many, drawn: standing, room: size, spots: all } = now.current;
		nodes.current = pointsOf(layer.current);
		const tags: (HeadBox & { rank: number })[] = [];
		let yours: HeadBox | null = null;
		for (const [index, node] of nodes.current) {
			const spot = all[index];
			if (!spot) {
				continue;
			}
			// The model's head, or the head of the outline that stands in.
			const head = standing.has(index) ? rest.current.get(index) : null;
			const point = head ?? standingHead(spot.place, size);
			const crown = Math.round(head?.crown ?? 0);
			putAt(node, point.x, point.y);
			node.style.setProperty("--sq-crown", `${crown}px`);
			const box = boxOf(node, index, snap(point.x), point.y - crown);
			if (box && spot.forward) {
				yours = box;
			} else if (box) {
				// A pair stands in front of everyone.
				tags.push({ ...box, rank: head?.paired ? -1 : spot.place.rank });
			}
		}
		hung.current = shiftTags(
			nodes.current,
			tags,
			yours,
			invitePluses(layer.current),
			many,
			size.width
		);
	}, []);

	// Follow the heads: every frame the stage draws.
	useEffect(() => {
		const stage = stageVersion > 0 ? stageRef.current : null;
		if (!stage) {
			return;
		}
		stage.onHeads((heads) => {
			const before = rest.current;
			const next = new Map<number, StageHead>();
			let moved = heads.length !== before.size;
			for (const head of heads) {
				const was = before.get(head.column);
				const resting = restingHead(was, head);
				next.set(head.column, resting);
				moved ||= stoodElsewhere(was, resting);
				const node = nodes.current.get(head.column);
				if (node && now.current.drawn.has(head.column)) {
					putAt(node, head.x, head.y);
					const tag = hung.current.get(head.column);
					followInside(node, tag, head.x, now.current.room.width);
				}
			}
			rest.current = next;
			if (moved) {
				settle();
			}
		});
		return () => {
			stage.onHeads(null);
			rest.current = new Map();
		};
	}, [stageRef, stageVersion, settle]);

	// Hang them again when who stands where, the room or a tag changes.
	const layoutKey = JSON.stringify([
		spots,
		room,
		[...drawn].sort((a, b) => a - b),
		columns.map(columnKey),
		compact,
	]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: layoutKey stands for everything settle reads
	useEffect(() => {
		settle();
		const watch = new ResizeObserver(settle);
		for (const node of nodes.current.values()) {
			const tag = node.querySelector(".sq-tag");
			if (tag) {
				watch.observe(tag);
			}
		}
		return () => watch.disconnect();
	}, [layoutKey, settle]);

	// A squad with mercs in a rank behind is a crowd: every tag is a small
	// one, and only yours keeps its title.
	const crowd = columns.some(
		(column, index) => column.kind === "merc" && (places[index]?.rank ?? 0) > 0
	);
	// So is everyone but you in a front rank of four or five: a full tag has
	// no room for a name in a column that narrow.
	const snug = crowd || room.column < SMALL_TAG_UNDER_PX;
	return (
		<ol
			className="sq__heads"
			data-big={big}
			data-crowd={crowd}
			data-narrow={compact}
			ref={layer}
		>
			{columns.map((column, index) => {
				const place = places[index];
				// An empty place has no tag: it is a plate on the floor, with a
				// plus over it where you can invite (lineup-marks.tsx InviteTaps).
				if (!place || (column.kind === "open" && !column.slot.pending)) {
					return null;
				}
				const forward = spots[index]?.forward ?? false;
				const small = compact || (snug && !forward);
				return (
					<HeadSpot
						column={column}
						drawn={drawn.has(index)}
						forward={forward}
						index={index}
						key={columnKey(column)}
						rank={place.rank}
						small={small}
					>
						{column.kind === "merc" ? (
							<MercTag
								avatar={avatarSize(small, compact && !forward)}
								className={
									column.classId ? levelClassLabel(column.classId) : null
								}
								look={plateLook(column.merc, equipped, catalog)}
								merc={column.merc}
								ready={isArrived(column)}
								showYou={mercCount > 1}
							/>
						) : (
							<InvitedTag slot={column.slot} />
						)}
					</HeadSpot>
				);
			})}
		</ol>
	);
}
