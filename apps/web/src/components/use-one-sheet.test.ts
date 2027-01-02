import { expect, test } from "bun:test";

import { type OneSheet, sheetActs } from "./use-one-sheet";

function start() {
	const box: { now: OneSheet<string> | null } = { now: null };
	const acts = sheetActs<string>((next) => {
		box.now = next(box.now);
	});
	return { acts, box };
}

test("a sheet closes itself", () => {
	const { acts, box } = start();
	acts.open("hat");
	expect(box.now?.of).toBe("hat");
	box.now?.close();
	expect(box.now).toBeNull();
});

test("the old sheet's way out leaves the new one open", () => {
	const { acts, box } = start();
	acts.open("hat");
	const old = box.now;
	acts.open("paint");
	old?.close();
	expect(box.now?.of).toBe("paint");
	expect(box.now?.key).not.toBe(old?.key);
});

test("the same thing opened again is a new sheet", () => {
	const { acts, box } = start();
	acts.open("hat");
	const old = box.now;
	acts.open("hat");
	old?.close();
	expect(box.now?.of).toBe("hat");
	acts.shut();
	expect(box.now).toBeNull();
});

test("a sheet turned to another thing is still the same sheet", () => {
	const { acts, box } = start();
	acts.turn("hat");
	expect(box.now).toBeNull();
	acts.open("hat");
	const old = box.now;
	acts.turn("paint");
	expect(box.now?.of).toBe("paint");
	expect(box.now?.key).toBe(old?.key);
	old?.close();
	expect(box.now).toBeNull();
});
