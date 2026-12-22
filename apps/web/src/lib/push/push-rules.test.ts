import { describe, expect, test } from "bun:test";
import type { RenownNotification } from "@renown/game-data";

import { EMPTY_LEDGER } from "@/components/notifications/notification-view";
import { keyBytes, madeWithKey, pushPlace } from "./push-rules";
import { isDone } from "./push-shown";

const DESKTOP = {
	maxTouchPoints: 0,
	standalone: false,
	supported: true,
	userAgent:
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
};
const IPHONE = {
	maxTouchPoints: 5,
	standalone: false,
	supported: false,
	userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari",
};

describe("pushPlace", () => {
	test("a desktop browser can turn notifications on", () => {
		expect(pushPlace(DESKTOP)).toBe("ready");
		expect(pushPlace({ ...DESKTOP, supported: false })).toBe("unsupported");
	});

	test("an iPhone or iPad tab needs the home screen first", () => {
		expect(pushPlace(IPHONE)).toBe("home-screen");
		const iPad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari";
		expect(pushPlace({ ...IPHONE, userAgent: iPad })).toBe("home-screen");
		expect(pushPlace({ ...DESKTOP, userAgent: iPad })).toBe("ready");
		expect(pushPlace({ ...IPHONE, standalone: true, supported: true })).toBe(
			"ready"
		);
	});

	test("the game's own window shows nothing", () => {
		expect(
			pushPlace({
				...DESKTOP,
				userAgent: "Mozilla/5.0 (Windows NT 10.0; Valve Client/default/1)",
			})
		).toBe("hidden");
	});
});

describe("the server's key", () => {
	test("is read from base64url without padding", () => {
		expect([...keyBytes("-_8B")]).toEqual([251, 255, 1]);
		expect([...keyBytes("AQI")]).toEqual([1, 2]);
	});

	test("tells a subscription of an older key", () => {
		expect(madeWithKey(keyBytes("AQI").buffer, "AQI")).toBe(true);
		expect(madeWithKey(keyBytes("AQI").buffer, "AQM")).toBe(false);
		expect(madeWithKey(null, "AQI")).toBe(true);
	});
});

describe("a notification the site is done with", () => {
	const asked = "2026-11-20T12:00:00.000Z";
	const shown = { at: "2026-11-20T11:59:00.000Z", id: "notice-1" };
	const item = {
		createdAt: shown.at,
		id: shown.id,
		readAt: null,
	} as RenownNotification;

	test("stays while it is unread in the bell", () => {
		expect(isDone(shown, [item], EMPTY_LEDGER, asked)).toBe(false);
	});

	test("goes once it is read, here or on another device", () => {
		expect(
			isDone(
				shown,
				[item],
				{ ...EMPTY_LEDGER, read: new Set([shown.id]) },
				asked
			)
		).toBe(true);
		expect(
			isDone(shown, [{ ...item, readAt: asked }], EMPTY_LEDGER, asked)
		).toBe(true);
	});

	test("goes when the bell has it no more, but not when it is newer", () => {
		expect(isDone(shown, [], EMPTY_LEDGER, asked)).toBe(true);
		expect(
			isDone(
				{ ...shown, at: "2026-11-20T12:00:05.000Z" },
				[],
				EMPTY_LEDGER,
				asked
			)
		).toBe(false);
	});
});
