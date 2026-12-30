import { beforeAll, describe, expect, test } from "bun:test";

import type * as SoundsModule from "./live-board-sounds";

// One sound for each piece of news on the live board. A lost wave goes back
// to setup with the same number: no reward sound for it.

let newsSound: typeof SoundsModule.newsSound;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ newsSound } = await import("./live-board-sounds"));
}, 30_000);

function heard(
	fields: Partial<SoundsModule.HeardState> = {}
): SoundsModule.HeardState {
	return {
		extraction: false,
		lost: false,
		paid: new Set(),
		phase: "wave",
		wave: 3,
		...fields,
	};
}

describe("the sound of a wave's end", () => {
	test("a cleared wave plays the reward sound, once", () => {
		const cleared = heard({ phase: "setup", wave: 4 });
		expect(newsSound(heard(), cleared)).toBe("xp");
		expect(newsSound(cleared, heard({ wave: 4 }))).toBeNull();
	});

	test("a lost wave, back in setup for the same one, plays none", () => {
		expect(newsSound(heard(), heard({ phase: "setup" }))).toBeNull();
	});

	test("the mission's end and a lost signal keep their own", () => {
		expect(newsSound(heard(), heard({ phase: "won" }))).toBe("level-up");
		expect(newsSound(heard(), heard({ phase: "lost" }))).toBe("error");
		expect(newsSound(heard(), heard({ lost: true }))).toBe("notify");
	});
});
