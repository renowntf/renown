// Where the name tags of the home lobby hang (lineup-heads.tsx): over each
// merc's head. No markup and no three.js here, so it can be tested on its
// own.
//
// A tag follows its merc's head on the stage. Until the model stands (or
// with no WebGL at all) it hangs where the head of the traced outline is,
// by the same geometry the stage and squad.css share. Two tags that would
// cover each other stack: the one placed later steps up over the other and
// points down at its head with a longer tail.

import { RANK_LIFT, rankScale } from "./lineup-rows";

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
	taken: readonly TagRect[] = []
): Map<number, TagShift> {
	if (!yours) {
		return stackTags(tags, taken);
	}
	let best = stackTags([yours, ...tags], taken);
	for (let turn = 1; turn <= tags.length; turn += 1) {
		const other = stackTags(
			[...tags.slice(0, turn), yours, ...tags.slice(turn)],
			taken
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
	taken: readonly TagRect[] = []
): Map<number, TagShift> {
	const placed: TagRect[] = [...taken];
	const shifts = new Map<number, TagShift>();
	for (const tag of tags) {
		let best = liftedClear(tag, 0, placed);
		if (best.step > 0) {
			for (const slide of slidesPast(tag, placed)) {
				const other = liftedClear(tag, slide, placed);
				if (costOf(other) < costOf(best)) {
					best = other;
				}
			}
		}
		placed.push(rectOf(tag, best));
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

/** A tag slid this far to the side, stepped up until nothing is in its way. */
function liftedClear(
	tag: TagBox,
	slide: number,
	placed: readonly TagRect[]
): TagShift {
	const shift = { slide, step: 0 };
	for (let pass = 0; pass <= placed.length; pass += 1) {
		const at = rectOf(tag, shift);
		const blocker = placed.find(
			(other) =>
				at.left < other.right + TAG_CLEAR &&
				at.right > other.left - TAG_CLEAR &&
				at.top < other.bottom + TAG_CLEAR &&
				at.bottom > other.top - TAG_CLEAR
		);
		if (!blocker) {
			break;
		}
		shift.step = Math.ceil(tag.y - TAG_GAP - (blocker.top - TAG_CLEAR));
	}
	return shift;
}

/** The slides that take a tag just past one side of something placed, in
 * whole pixels, as far as its tail lets it go. */
function slidesPast(tag: TagBox, placed: readonly TagRect[]): number[] {
	const most = Math.max(
		0,
		Math.min(tag.width * SLIDE_SHARE, tag.width / 2 - TAIL_ROOM)
	);
	const slides: number[] = [];
	for (const other of placed) {
		const left = Math.floor(other.left - TAG_CLEAR - tag.x - tag.width / 2);
		const right = Math.ceil(other.right + TAG_CLEAR - tag.x + tag.width / 2);
		for (const slide of [left, right]) {
			if (slide !== 0 && Math.abs(slide) <= most) {
				slides.push(slide);
			}
		}
	}
	return slides;
}
