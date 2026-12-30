import { describe, expect, test } from "bun:test";

import { pictureLine } from "./picture-line";

/** A line that writes down what it does; `card.done` is the graphics card. */
function line() {
	const log: string[] = [];
	const card = { done: false };
	const pictures = pictureLine<string>({
		copy: (picture) => log.push(`copy ${picture}`),
		draw: (picture) => log.push(`draw ${picture}`),
		mark: () => () => card.done,
	});
	return { card, log, pictures };
}

describe("pictureLine", () => {
	test("copies a picture only once the card has finished it", () => {
		const { card, log, pictures } = line();
		pictures.step(() => ["a"]);
		pictures.step(() => ["b"]);
		expect(log).toEqual(["draw a"]);
		card.done = true;
		pictures.step(() => []);
		expect(log).toEqual(["draw a", "copy a"]);
	});

	test("draws one picture at a time, in order", () => {
		const { card, log, pictures } = line();
		card.done = true;
		pictures.step(() => ["a", "b"]);
		pictures.step(() => ["never"]);
		pictures.step(() => ["c"]);
		expect(log).toEqual(["draw a", "copy a", "draw b", "copy b", "draw c"]);
	});

	test("forgets its pictures when it is cleared", () => {
		const { card, log, pictures } = line();
		pictures.step(() => ["a", "b"]);
		pictures.clear();
		card.done = true;
		pictures.step(() => []);
		expect(log).toEqual(["draw a"]);
	});
});
