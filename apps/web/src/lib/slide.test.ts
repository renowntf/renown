import { expect, test } from "bun:test";

import {
	boxBetween,
	lastSpeed,
	rowScroll,
	slideEase,
	slideShown,
	slideTo,
	slideTop,
	slideTravel,
} from "./slide";

test("the page is under the finger, and gives way a little past the ends", () => {
	expect(slideShown(-120, true)).toBe(-120);
	expect(slideShown(-120, false)).toBe(-30);
});

test("a slow drag needs half the way, a flick does not", () => {
	expect(slideTo(-180, 0, 390)).toBe(0);
	expect(slideTo(-200, 0, 390)).toBe(1);
	expect(slideTo(200, 0, 390)).toBe(-1);
	expect(slideTo(-40, -0.8, 390)).toBe(1);
	expect(slideTo(40, 0.8, 390)).toBe(-1);
	expect(slideTo(0, 0, 390)).toBe(0);
});

test("a flick back takes the page back, however far it came", () => {
	expect(slideTo(-300, 0.8, 390)).toBe(0);
	expect(slideTo(300, -0.8, 390)).toBe(0);
});

test("the next page waits past the edge of what cuts them off", () => {
	expect(slideTravel(358, 390)).toBe(390);
	expect(slideTravel(390, 390)).toBe(406);
});

test("a scrolled page shows its tabs again, and one at its top stays", () => {
	expect(slideTop(900, 60)).toBe(60);
	expect(slideTop(20, 60)).toBe(20);
	expect(slideTop(900, -8)).toBe(0);
});

test("a finger that stopped has no speed", () => {
	const path = [
		{ at: 0, x: 0 },
		{ at: 20, x: -40 },
	];
	expect(lastSpeed(path, 20, 80)).toBe(-2);
	expect(lastSpeed(path, 400, 80)).toBe(0);
	expect(lastSpeed([], 0, 80)).toBe(0);
});

test("the curve starts at rest's start, ends at its end and is fast first", () => {
	expect(slideEase(0)).toBe(0);
	expect(slideEase(1)).toBe(1);
	expect(slideEase(0.5)).toBeGreaterThan(0.8);
	expect(slideEase(0.2)).toBeLessThan(slideEase(0.4));
});

test("the mark fits both tabs, also of different widths", () => {
	const short = { height: 40, left: 0, top: 4, width: 60 };
	const long = { height: 44, left: 66, top: 0, width: 140 };
	expect(boxBetween(short, long, 0)).toEqual(short);
	expect(boxBetween(short, long, 1)).toEqual(long);
	expect(boxBetween(short, long, 0.5)).toEqual({
		height: 42,
		left: 33,
		top: 2,
		width: 100,
	});
});

test("the open tab stands in the middle of its row, as far as it goes", () => {
	const row = { clientWidth: 300, scrollWidth: 800 };
	expect(rowScroll({ left: 0, width: 80 }, row)).toBe(0);
	expect(rowScroll({ left: 400, width: 100 }, row)).toBe(300);
	expect(rowScroll({ left: 720, width: 80 }, row)).toBe(500);
	expect(
		rowScroll({ left: 50, width: 80 }, { clientWidth: 300, scrollWidth: 300 })
	).toBe(0);
});
