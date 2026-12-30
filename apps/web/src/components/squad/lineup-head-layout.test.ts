import { describe, expect, test } from "bun:test";

import {
	BIG_SQUAD_RULES,
	hangTags,
	PLAIN_RULES,
	restingHead,
	slideInside,
	stackTags,
	standingHead,
	TAG_GAP,
	type TagBox,
} from "./lineup-head-layout";
import { RANK_LIFT, RANK_SCALE } from "./lineup-rows";

const ROOM = { column: 100, feet: 80, height: 600, rankLift: 0, width: 800 };

function tag(key: number, x: number, y: number, width = 100): TagBox {
	return { height: 30, key, width, x, y };
}

/** Where a tag ends up: its box in the room. */
function boxOf(box: TagBox, shift: { slide: number; step: number }) {
	const bottom = box.y - TAG_GAP - shift.step;
	return {
		bottom,
		left: box.x + shift.slide - box.width / 2,
		right: box.x + shift.slide + box.width / 2,
		top: bottom - box.height,
	};
}

function overlap(
	tags: readonly TagBox[],
	shifts: ReturnType<typeof stackTags>
) {
	const boxes = tags.map((box) =>
		boxOf(box, shifts.get(box.key) ?? { slide: 0, step: 0 })
	);
	return boxes.some((a, i) =>
		boxes.some(
			(b, j) =>
				j > i &&
				a.left < b.right &&
				a.right > b.left &&
				a.top < b.bottom &&
				a.bottom > b.top
		)
	);
}

describe("standingHead", () => {
	test("a merc in the middle of the front rank stands over the feet line", () => {
		const head = standingHead(
			{ across: 0, drop: 0, rank: 0, tall: 1.28 },
			ROOM
		);
		expect(head.x).toBe(400);
		expect(head.y).toBeCloseTo(600 - 80 - 128, 5);
	});

	test("each column is one step to the side, a step forward is lower", () => {
		const head = standingHead(
			{ across: -2, drop: 0.1, rank: 0, tall: 1 },
			ROOM
		);
		expect(head.x).toBe(200);
		expect(head.y).toBeCloseTo(600 - (80 - 10) - 100, 5);
	});

	test("a rank behind stands smaller and higher, and higher again over tags", () => {
		const place = { across: 1, drop: 0, rank: 1, tall: 1 };
		const plain = standingHead(place, ROOM);
		expect(plain.x).toBeCloseTo(400 + 100 * RANK_SCALE, 5);
		expect(plain.y).toBeCloseTo(
			600 - RANK_LIFT * 100 - 80 * RANK_SCALE - 100 * RANK_SCALE,
			5
		);
		const lifted = standingHead(place, { ...ROOM, rankLift: 40 });
		expect(lifted.y).toBeCloseTo(plain.y - 40, 5);
	});
});

describe("stackTags", () => {
	test("tags with room hang right over their heads", () => {
		const shifts = stackTags([tag(0, 100, 300), tag(1, 220, 300)]);
		expect(shifts.get(0)).toEqual({ slide: 0, step: 0 });
		expect(shifts.get(1)).toEqual({ slide: 0, step: 0 });
	});

	test("two mercs leaning together: the later tag slides aside", () => {
		const tags = [tag(0, 100, 300), tag(1, 190, 300)];
		const shifts = stackTags(tags);
		expect(shifts.get(0)).toEqual({ slide: 0, step: 0 });
		expect(shifts.get(1)?.step).toBe(0);
		expect(shifts.get(1)?.slide).toBeGreaterThan(0);
		expect(overlap(tags, shifts)).toBe(false);
	});

	test("a tag right over another steps up, with no slide", () => {
		const tags = [tag(0, 100, 300), tag(1, 110, 310)];
		const shifts = stackTags(tags);
		expect(shifts.get(1)?.slide).toBe(0);
		expect(shifts.get(1)?.step).toBeGreaterThan(20);
		expect(overlap(tags, shifts)).toBe(false);
	});

	test("a full squad never has two tags over each other", () => {
		const tags: TagBox[] = [];
		for (let index = 0; index < 5; index += 1) {
			tags.push(tag(index, 100 + index * 105, 300, 120));
		}
		for (let index = 0; index < 4; index += 1) {
			tags.push(tag(5 + index, 150 + index * 100, 262, 110));
		}
		tags.push(tag(9, 320, 230, 110));
		expect(overlap(tags, stackTags(tags))).toBe(false);
	});

	test("between two tags it slides past one and steps over the other", () => {
		// A wide tag on the left at the same height, a low one on the right:
		// straight up would be a whole tag's height, a slide and a short step
		// is far less.
		const left = tag(0, 100, 300, 150);
		const right = tag(1, 330, 320, 100);
		const middle = tag(2, 200, 302, 100);
		const tags = [left, right, middle];
		const shifts = stackTags(tags);
		expect(shifts.get(2)?.slide).toBeGreaterThan(0);
		expect(shifts.get(2)?.step).toBeLessThan(20);
		expect(overlap(tags, shifts)).toBe(false);
	});

	test("what stands in the room already is kept clear", () => {
		const button = { bottom: 300, left: 60, right: 140, top: 250 };
		const shifts = stackTags([tag(0, 100, 305)], [button]);
		expect(shifts.get(0)?.step).toBeGreaterThan(0);
	});
});

describe("a tag at the side of a narrow room", () => {
	const rules = { ...PLAIN_RULES, width: 390 };

	test("moves in until all of it shows", () => {
		const right = tag(0, 370, 300);
		const left = tag(1, 30, 300);
		const shifts = stackTags([right, left], [], rules);
		expect(shifts.get(0)).toEqual({ slide: -34, step: 0 });
		expect(shifts.get(1)).toEqual({ slide: 24, step: 0 });
	});

	test("steps over your tag rather than out of the room", () => {
		// A partner taunt on a phone: the two stand close, one at the side.
		const partner = tag(0, 355, 300);
		const yours = tag(1, 285, 312, 90);
		const shifts = hangTags([partner], yours, [], rules);
		const box = boxOf(partner, shifts.get(0) ?? { slide: 0, step: 0 });
		expect(box.right).toBeLessThanOrEqual(386);
		expect(overlap([partner, yours], shifts)).toBe(false);
	});

	test("keeps its tail when its merc is over the edge", () => {
		const gone = tag(0, 420, 300);
		expect(stackTags([gone], [], rules).get(0)?.slide).toBe(-38);
	});

	test("comes in further when a taunt takes its head to the edge", () => {
		const hung = tag(0, 330, 300);
		expect(slideInside(hung, 0, 390)).toBe(0);
		expect(slideInside({ ...hung, x: 345.5 }, 0, 390)).toBe(-9.5);
		// Back from the edge it hangs as it was stacked.
		expect(slideInside(hung, 0, 390)).toBe(0);
		expect(slideInside({ ...hung, x: 345.5 }, -20, 390)).toBe(-20);
	});

	test("stays put in a room not measured yet", () => {
		const shifts = stackTags([tag(0, 370, 300)], [], { ...rules, width: 0 });
		expect(shifts.get(0)).toEqual({ slide: 0, step: 0 });
	});
});

describe("stackTags in a big squad", () => {
	test("two tags 5 px apart stay put, but not in a big squad", () => {
		const first = tag(0, 100, 300);
		const second = tag(1, 205, 300);
		const tags = [first, second];
		expect(stackTags(tags).get(1)).toEqual({ slide: 0, step: 0 });
		const shifts = stackTags(tags, [], BIG_SQUAD_RULES);
		const placed = (box: TagBox) =>
			boxOf(box, shifts.get(box.key) ?? { slide: 0, step: 0 });
		const a = placed(first);
		const b = placed(second);
		const apart = Math.max(b.left - a.right, a.top - b.bottom);
		expect(apart).toBeGreaterThanOrEqual(BIG_SQUAD_RULES.clear);
	});

	test("a tag does not hang over the tail of one placed before it", () => {
		// The first tag's tail runs from 291 down to its head at 300, at x 93
		// to 107; the second tag would hang right across it.
		const first = tag(0, 100, 300);
		const second = tag(1, 100, 335, 40);
		expect(stackTags([first, second]).get(1)).toEqual({ slide: 0, step: 0 });
		const shifts = stackTags([first, second], [], BIG_SQUAD_RULES);
		const moved = boxOf(second, shifts.get(1) ?? { slide: 0, step: 0 });
		const clearOfTail =
			moved.bottom <= 291 || moved.top >= 300 || moved.left >= 107;
		expect(clearOfTail).toBe(true);
		expect(overlap([first, second], shifts)).toBe(false);
	});
});

describe("hangTags", () => {
	test("with nobody in the way your tag hangs over your head", () => {
		const shifts = hangTags([tag(0, 100, 300)], tag(1, 400, 250, 180));
		expect(shifts.get(1)).toEqual({ slide: 0, step: 0 });
	});

	test("the way that lifts a tag the least wins", () => {
		// A merc behind your shoulder, a little under your tag: you step over
		// it a few pixels rather than it over yours by a whole tag.
		const behind = tag(0, 340, 262, 110);
		const yours = tag(1, 400, 250, 180);
		const shifts = hangTags([behind], yours);
		expect(shifts.get(0)).toEqual({ slide: 0, step: 0 });
		expect(shifts.get(1)?.step).toBeGreaterThan(0);
		expect(shifts.get(1)?.step).toBeLessThan(30);
		expect(overlap([behind, yours], shifts)).toBe(false);
	});
});

describe("the head a tag is stacked by", () => {
	const stood = {
		busy: false,
		column: 0,
		crown: 0,
		paired: false,
		x: 100,
		y: 50,
	};

	test("is the one drawn while the merc stands", () => {
		const now = { ...stood, x: 101 };
		expect(restingHead(undefined, now)).toBe(now);
		expect(restingHead(stood, now)).toBe(now);
	});

	test("stays where it was while he taunts alone", () => {
		expect(restingHead(stood, { ...stood, busy: true, x: 140 })).toBe(stood);
	});

	test("moves once when he has stepped out to a partner", () => {
		const met = { ...stood, busy: true, paired: true, x: 200 };
		const resting = restingHead(stood, met);
		expect(resting).toBe(met);
		expect(restingHead(resting, { ...met, x: 215 })).toBe(met);
		// On his way home he no longer counts as one of a pair.
		const leaving = restingHead(met, { ...met, paired: false, x: 160 });
		expect(leaving).toEqual({ ...met, paired: false });
		// So a next partner is a new place to stand.
		const again = { ...met, x: 300 };
		expect(restingHead(leaving, again)).toBe(again);
	});
});
