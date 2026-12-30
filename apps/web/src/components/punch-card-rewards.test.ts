import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";

import type * as RewardsModule from "./punch-card-rewards";

// What a device says about a Squad Banner when two mercs share the browser.
// Example accounts only.

const ONE = "example-user-1";
const TWO = "example-user-2";
const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const MINUTE = 60_000;

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
let rewards: typeof RewardsModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	rewards = await import("./punch-card-rewards");
});

beforeEach(() => {
	const kept = new Map<string, string>();
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			localStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, value: string) => kept.set(key, value),
			},
		},
	});
});

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

const pocket = (bannerPlanted: boolean): RewardsModule.StreakPocket => ({
	bannerPlanted,
	banners: 1,
	rerolls: 0,
});

describe("a Squad Banner on a shared browser", () => {
	test("tells the merc who planted it that it flew", () => {
		const { noteBanner } = rewards;
		expect(noteBanner(ONE, pocket(true), NOW)).toBeNull();
		const flew = NOW + MINUTE;
		expect(noteBanner(ONE, pocket(false), flew)).toBe(flew);
		expect(noteBanner(ONE, pocket(false), flew + MINUTE)).toBe(flew);
	});

	test("tells the next merc nothing about it", () => {
		const { noteBanner } = rewards;
		noteBanner(ONE, pocket(true), NOW);
		expect(noteBanner(TWO, pocket(false), NOW + MINUTE)).toBeNull();
		// The first merc still hears of their own banner.
		const flew = NOW + 2 * MINUTE;
		expect(noteBanner(ONE, pocket(false), flew)).toBe(flew);
		expect(noteBanner(TWO, pocket(false), flew)).toBeNull();
	});
});
