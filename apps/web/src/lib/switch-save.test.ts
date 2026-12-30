import { describe, expect, test } from "bun:test";

import { switchSaver } from "./switch-save";

/** A switch that starts off, with saves answered by hand. */
function example(saved: () => boolean | null) {
	let side = false;
	const saves: { answer: (worked: boolean) => void; next: boolean }[] = [];
	const saving: string[][] = [];
	const change = switchSaver<string>((now) => saving.push([...now]));
	return {
		press: (key = "party") =>
			change(key, {
				next: !side,
				read: () => Promise.resolve(saved()),
				save: (next) =>
					new Promise((answer) => {
						saves.push({ answer, next });
					}),
				show: (on) => {
					side = on;
				},
			}),
		saves,
		saving,
		side: () => side,
	};
}

describe("saving a switch", () => {
	test("two quick presses that fail end on the saved side", async () => {
		const one = example(() => false);
		const first = one.press();
		const second = one.press();
		expect(one.saves.map((save) => save.next)).toEqual([true]);
		expect(one.side()).toBe(true);
		one.saves[0]?.answer(false);
		expect(await first).toBe(false);
		expect(await second).toBe(true);
		expect(one.side()).toBe(false);
	});

	test("a save whose answer was lost shows what is saved", async () => {
		const one = example(() => true);
		const pressed = one.press();
		one.saves[0]?.answer(false);
		expect(await pressed).toBe(true);
		expect(one.side()).toBe(true);
	});

	test("with nothing to read it goes back to the earlier side", async () => {
		const one = example(() => null);
		const pressed = one.press();
		one.saves[0]?.answer(false);
		expect(await pressed).toBe(false);
		expect(one.side()).toBe(false);
	});

	test("the switch is free again once its save is over", async () => {
		const one = example(() => false);
		const first = one.press();
		one.saves[0]?.answer(true);
		await first;
		const second = one.press();
		one.saves[1]?.answer(true);
		await second;
		expect(one.saves.map((save) => save.next)).toEqual([true, false]);
		expect(one.side()).toBe(false);
		expect(one.saving).toEqual([["party"], [], ["party"], []]);
	});

	test("another switch does not wait", async () => {
		const one = example(() => false);
		const presses = [one.press("party"), one.press("items")];
		expect(one.saves).toHaveLength(2);
		for (const save of one.saves) {
			save.answer(true);
		}
		await Promise.all(presses);
	});
});
