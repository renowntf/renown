import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
	type LookAim,
	PARTY_LOOK_BEAT_MS,
	PARTY_LOOK_HEARD_MS,
	PARTY_LOOK_PITCH,
	PARTY_LOOK_YAW,
} from "@renown/game-data";

import { lineupColumns } from "./lineup-columns";
import {
	aimTowards,
	createLookSender,
	easeLook,
	type HeldLook,
	partyAfter,
	someoneElseIn,
} from "./lineup-look";

describe("Where a merc looks", () => {
	test("is towards the pointer, and no further than a neck turns", () => {
		expect(aimTowards(0, 0)).toEqual({ pitch: 0, yaw: 0 });
		expect(aimTowards(1, 0).yaw).toBeGreaterThan(20);
		expect(aimTowards(-1, 0).yaw).toBe(-aimTowards(1, 0).yaw);
		expect(aimTowards(0, 0.4).pitch).toBeGreaterThan(5);
		expect(aimTowards(50, 0).yaw).toBe(PARTY_LOOK_YAW);
		expect(aimTowards(0, -50).pitch).toBe(-PARTY_LOOK_PITCH);
	});

	test("eases in, and back to the pose until nothing is left of it", () => {
		const aim = { pitch: 0, yaw: 45 };
		let held: HeldLook | null = easeLook(null, aim, 1 / 30);
		expect(held?.weight).toBeGreaterThan(0);
		expect(held?.weight).toBeLessThan(0.5);
		for (let step = 0; step < 40; step += 1) {
			held = easeLook(held, aim, 1 / 30);
		}
		expect(held?.weight).toBeCloseTo(1, 2);
		expect(held?.yaw).toBeCloseTo(Math.PI / 4, 2);
		for (let step = 0; step < 60; step += 1) {
			held = easeLook(held, null, 1 / 30);
		}
		expect(held).toBeNull();
	});
});

describe("Who could be watching", () => {
	const merc = (key: string, you: boolean, steamId: string | null) => ({
		classId: null,
		displayName: `Example ${key}`,
		key,
		steamId,
		you,
	});
	const you = merc("1", true, "76561198000009001");
	const mate = merc("2", false, "76561198000009002");

	test("is another merc with Steam, never you or an open place", () => {
		const open = [{ key: "empty:1", note: "" }];
		expect(someoneElseIn(lineupColumns([you], open, 6))).toBe(false);
		expect(someoneElseIn(lineupColumns([you, mate], open, 6))).toBe(true);
		const guest = merc("3", false, null);
		expect(someoneElseIn(lineupColumns([you, guest], [], 6))).toBe(false);
	});

	test("is the party the API says, and a failed read changes nothing", () => {
		const party = { data: { partyId: "example-party" }, ok: true } as const;
		const none = { data: { partyId: null }, ok: true } as const;
		expect(partyAfter(undefined, party)).toBe("example-party");
		expect(partyAfter("example-party", none)).toBeNull();
		expect(partyAfter("example-party", { ok: false })).toBe("example-party");
		expect(partyAfter(undefined, { ok: false })).toBeUndefined();
	});
});

describe("What the party is told", () => {
	let sent: (LookAim | null)[] = [];
	let clock = 0;
	let taken = true;
	const post = (aim: LookAim | null) => {
		sent.push(aim);
		return Promise.resolve(taken);
	};
	/** Moves the timers and the sender's clock on together. */
	async function pass(ms: number) {
		for (let gone = 0; gone < ms; gone += 50) {
			clock += 50;
			jest.advanceTimersByTime(50);
			// The answer to a post comes in between.
			await Promise.resolve();
		}
	}

	beforeEach(() => {
		jest.useFakeTimers();
		sent = [];
		clock = 0;
		taken = true;
	});
	afterEach(() => {
		jest.useRealTimers();
	});

	test("nobody watching: only that the lineup is there", async () => {
		const sender = createLookSender(post, () => clock);
		for (let yaw = 0; yaw < 20; yaw += 1) {
			sender.look({ pitch: 0, yaw });
			await pass(100);
		}
		expect(sent).toEqual([null]);
		await pass(PARTY_LOOK_BEAT_MS);
		expect(sent).toEqual([null, { pitch: 0, yaw: 19 }]);
		sender.stop();
	});

	test("someone watching: every new look, four a second at most", async () => {
		const sender = createLookSender(post, () => clock);
		await pass(1000);
		sender.heard();
		sent = [];
		for (let yaw = 1; yaw <= 20; yaw += 1) {
			sender.look({ pitch: 0, yaw });
			await pass(50);
		}
		await pass(300);
		expect(sent.length).toBeGreaterThan(2);
		expect(sent.length).toBeLessThanOrEqual(6);
		expect(sent.at(-1)).toEqual({ pitch: 0, yaw: 20 });

		// They left: quiet again.
		await pass(PARTY_LOOK_HEARD_MS);
		sent = [];
		sender.look({ pitch: 9, yaw: 0 });
		await pass(300);
		expect(sent.length).toBeLessThanOrEqual(1);
		sender.stop();
	});

	test("a refusal keeps it quiet for a while", async () => {
		taken = false;
		const sender = createLookSender(post, () => clock);
		await pass(25_000);
		expect(sent).toHaveLength(1);
		await pass(10_000);
		expect(sent).toHaveLength(2);
		sender.stop();
	});
});
