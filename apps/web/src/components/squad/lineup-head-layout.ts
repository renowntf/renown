// Where the name tags of the home lobby hang (lineup-heads.tsx): over each
// merc's head. No markup and no three.js here, so it can be tested on its
// own.
//
// A tag follows its merc's head on the stage. Until the model stands (or
// with no WebGL at all) it hangs where the head of the traced outline is,
// by the same geometry the stage and squad.css share. Two tags that would
// cover each other stack: the one placed later steps up over the other and
// points down at its head with a longer tail. In a big squad (seven mercs or
// more) they keep further apart, and a tag does not hang over the tail of
// one placed before it.

import { RANK_LIFT, rankScale } from "./lineup-rows";
import type { StageHead } from "./lineup-stage-sizes";

/** The room's size and the lineup's measures, in pixels. */
export interface HeadRoom {
	/** One column of the front rank. */
	column: number;
	/** From the bottom of the room to the feet of the front rank. */
	feet: number;
	height: number;
	/** Extra height of each rank behind, over RANK_LIFT. */
	rankLift: number;
	width: number;
}

/** One place of the lineup, as lineup-rows.ts and the stage stand it. */
export interface HeadPlace {
	/** Columns of its rank from the middle of the room, its nudge included. */
	across: number;
	/** How far down the screen its feet stand from its rank's line, in
	 * columns: its depth on the stage times the camera's tilt. */
	drop: number;
	rank: number;
	/** How tall it stands, in columns of its rank. */
	tall: number;
}

export interface HeadPoint {
	x: number;
	y: number;
}

/**
 * The top of the head of whoever stands in a place, from the room's top
 * left: where the model's head is in its stand pose, give or take a lean.
 */
export function standingHead(place: HeadPlace, room: HeadRoom): HeadPoint {
	const scale = rankScale(place.rank);
	const feet =
		place.rank * (RANK_LIFT * room.column + room.rankLift) +
		(room.feet - place.drop * room.column) * scale;
	return {
		x: room.width / 2 + place.across * scale * room.column,
		y: room.height - feet - place.tall * room.column * scale,
	};
}

/** The head a merc's tag is stacked by. A taunt moves the head about, so a
 * taunting merc keeps the one he had: his tag follows him and does not jump.
 * One who steps out to a partner stands somewhere else, next to another tag:
 * there the tags are stacked again, once. */
export function restingHead(
	was: StageHead | undefined,
	head: StageHead
): StageHead {
	if (!(was && head.busy) || (head.paired && !was.paired)) {
		return head;
	}
	return was.paired === head.paired ? was : { ...was, paired: head.paired };
}

/** A tag to place: its size, and the point of the head it hangs over. */
export interface TagBox {
	height: number;
	key: number;
	width: number;
	x: number;
	/** The top of the head, hat and all. */
	y: number;
}

/** How a tag moved off its head to keep clear of the others, in pixels. */
export interface TagShift {
	/** Sideways, right being positive: its tail stays on the head. */
	slide: number;
	/** Up. */
	step: number;
}

/** A tag's tail is this long when nothing is in its way... */
export const TAG_GAP = 9;
/** ...two tags keep this far apart... */
const TAG_CLEAR = 3;
/** ...a tag slides no further than this share of its width to the side... */
const SLIDE_SHARE = 0.3;
/** ...its tail stays this far inside its end... */
const TAIL_ROOM = 12;
/** ...and a pixel to the side is this much better than a pixel up: a tag
 * off to one side still reads as its merc's, a tag far overhead does not. */
const SLIDE_COST = 0.5;
/** ...and it stays this far inside the room. */
const EDGE_ROOM = 4;
/** Half a tail's width (squad-heads.css .sq-tag::after, 14px). */
const TAIL_HALF = 7;

/** How tags keep clear of each other. */
export interface TagRules {
	/** How far apart two tags keep, in pixels. */
	clear: number;
	/** Whether a tag keeps off the tails of the tags placed before it. */
	tails: boolean;
	/** The room's width in pixels: no tag hangs over its edge, as the tag of a
	 * merc at the side of a phone would. */
	width?: number;
}

export const PLAIN_RULES: TagRules = { clear: TAG_CLEAR, tails: false };

/** A big squad (Big Squad, seven mercs or more): the tags are one line each
 * and many stand close, so they keep a gap wider than their shadow, and none
 * hangs over another's tail, where it would hide which merc it points at. */
export const BIG_SQUAD_RULES: TagRules = { clear: 8, tails: true };

/** A box in the room no tag may cover: an Invite button, say. */
export interface TagRect {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/**
 * How every tag hangs, yours included. You stand taller than the rest, so
 * your tag is level with the tags of the rank behind you. It is tried at
 * every turn, from first (it hangs right over your head and the others move
 * out of its way) to last (it moves out of theirs), and the way that moves
 * the tags the least wins.
 */
export function hangTags(
	tags: readonly TagBox[],
	yours: TagBox | null,
	taken: readonly TagRect[] = [],
	rules: TagRules = PLAIN_RULES
): Map<number, TagShift> {
	if (!yours) {
		return stackTags(tags, taken, rules);
	}
	let best = stackTags([yours, ...tags], taken, rules);
	for (let turn = 1; turn <= tags.length; turn += 1) {
		const other = stackTags(
			[...tags.slice(0, turn), yours, ...tags.slice(turn)],
			taken,
			rules
		);
		if (strainOf(other) < strainOf(best)) {
			best = other;
		}
	}
	return best;
}

/** How far a whole squad's tags moved off their heads: every move, and the
 * highest step once more, so one tag far overhead is worse than two a little
 * up. */
function strainOf(shifts: ReadonlyMap<number, TagShift>): number {
	let sum = 0;
	let highest = 0;
	for (const shift of shifts.values()) {
		sum += costOf(shift);
		highest = Math.max(highest, shift.step);
	}
	return sum + highest;
}

/**
 * How each tag moves so that no two cover each other, by key. The tags are
 * placed in the order given: the first ones hang right over their heads. A
 * later one that would cover them moves the least it can: a little to the
 * side (two mercs leaning towards each other), up over them, or both. Give
 * the mercs in front first and the tallest (you, on the lobby) last. `taken`
 * is what stands in the room already.
 */
export function stackTags(
	tags: readonly TagBox[],
	taken: readonly TagRect[] = [],
	rules: TagRules = PLAIN_RULES
): Map<number, TagShift> {
	const placed: TagRect[] = [...taken];
	const shifts = new Map<number, TagShift>();
	for (const tag of tags) {
		const inside = slideInside(tag, 0, rules.width);
		let best = liftedClear(tag, inside, placed, rules.clear);
		if (best.step > 0) {
			const slides = slidesPast(tag, placed, rules.clear).filter(
				(slide) => slideInside(tag, slide, rules.width) === slide
			);
			for (const slide of slides) {
				const other = liftedClear(tag, slide, placed, rules.clear);
				if (costOf(other) < costOf(best)) {
					best = other;
				}
			}
		}
		const rect = rectOf(tag, best);
		placed.push(rect);
		// Its tail stays over the head, wherever the tag slid: from under the
		// tag down to the head.
		if (rules.tails && tag.y > rect.bottom) {
			placed.push({
				bottom: tag.y,
				left: tag.x - TAIL_HALF,
				right: tag.x + TAIL_HALF,
				top: rect.bottom,
			});
		}
		shifts.set(tag.key, best);
	}
	return shifts;
}

function costOf(shift: TagShift): number {
	return shift.step + Math.abs(shift.slide) * SLIDE_COST;
}

function rectOf(tag: TagBox, shift: TagShift): TagRect {
	const bottom = tag.y - TAG_GAP - shift.step;
	return {
		bottom,
		left: tag.x + shift.slide - tag.width / 2,
		right: tag.x + shift.slide + tag.width / 2,
		top: bottom - tag.height,
	};
}

/** The slide nearest to this one that keeps a tag inside the room, as far as
 * its tail lets it go. The tags are stacked once, and a taunt moves the head
 * after that: lineup-heads.tsx asks again on every frame. */
export function slideInside(
	tag: Pick<TagBox, "width" | "x">,
	slide: number,
	width?: number
): number {
	const half = tag.width / 2;
	if (!width || tag.width + 2 * EDGE_ROOM > width) {
		return slide;
	}
	const least = EDGE_ROOM + half - tag.x;
	const most = width - EDGE_ROOM - half - tag.x;
	const tail = Math.max(0, half - TAIL_ROOM);
	const kept = Math.min(most, Math.max(least, slide));
	return Math.min(tail, Math.max(-tail, kept));
}

/** A tag slid this far to the side, stepped up until nothing is in its way. */
function liftedClear(
	tag: TagBox,
	slide: number,
	placed: readonly TagRect[],
	clear: number
): TagShift {
	const shift = { slide, step: 0 };
	for (let pass = 0; pass <= placed.length; pass += 1) {
		const at = rectOf(tag, shift);
		const blocker = placed.find(
			(other) =>
				at.left < other.right + clear &&
				at.right > other.left - clear &&
				at.top < other.bottom + clear &&
				at.bottom > other.top - clear
		);
		if (!blocker) {
			break;
		}
		shift.step = Math.ceil(tag.y - TAG_GAP - (blocker.top - clear));
	}
	return shift;
}

/** The slides that take a tag just past one side of something placed, in
 * whole pixels, as far as its tail lets it go. */
function slidesPast(
	tag: TagBox,
	placed: readonly TagRect[],
	clear: number
): number[] {
	const most = Math.max(
		0,
		Math.min(tag.width * SLIDE_SHARE, tag.width / 2 - TAIL_ROOM)
	);
	const slides: number[] = [];
	for (const other of placed) {
		const left = Math.floor(other.left - clear - tag.x - tag.width / 2);
		const right = Math.ceil(other.right + clear - tag.x + tag.width / 2);
		for (const slide of [left, right]) {
			if (slide !== 0 && Math.abs(slide) <= most) {
				slides.push(slide);
			}
		}
	}
	return slides;
}
