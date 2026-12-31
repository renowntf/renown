import { beforeAll, describe, expect, test } from "bun:test";

import { forgetPageMerc, isOtherMerc, meetMerc } from "./page-merc";
import type { endSession as endSessionType } from "./sign-out";

let endSession: typeof endSessionType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ endSession } = await import("./sign-out"));
});

type Parts = NonNullable<Parameters<typeof endSessionType>[1]>;

/** Notes what happened, in order. */
function browser(change: Partial<Parts> = {}) {
	const done: string[] = [];
	const parts: Parts = {
		dropPush: () => {
			done.push("notifications off");
			return Promise.resolve();
		},
		forget: (userId) => done.push(`forgot ${userId}`),
		forgetWallet: () => done.push("forgot the wallet"),
		isOnline: () => true,
		signOut: () => {
			done.push("signed out");
			return Promise.resolve({ error: null });
		},
		...change,
	};
	return { done, parts };
}

describe("signing out", () => {
	test("ends the session first, then drops what the browser keeps", async () => {
		const { done, parts } = browser();
		await endSession("user-1", parts);
		expect(done).toEqual([
			"signed out",
			"forgot the wallet",
			"forgot user-1",
			"notifications off",
		]);
	});

	test("the page is nobody's after it, and still the merc's when it failed", async () => {
		meetMerc("user-1");
		const { parts } = browser({
			signOut: () => Promise.resolve({ error: { status: 500 } }),
		});
		await expect(endSession("user-1", parts)).rejects.toThrow();
		expect(isOtherMerc("user-2")).toBe(true);
		await endSession("user-1", browser().parts);
		expect(isOtherMerc("user-2")).toBe(false);
		forgetPageMerc();
	});

	test("the wallet goes also when the page does not know who was signed in", async () => {
		const { done, parts } = browser();
		await endSession(null, parts);
		expect(done).toContain("forgot the wallet");
	});

	test("a refused sign-out keeps notifications and the saved record", async () => {
		const { done, parts } = browser({
			signOut: () => Promise.resolve({ error: { status: 500 } }),
		});
		await expect(endSession("user-1", parts)).rejects.toThrow(
			"Signing out did not work. Try again."
		);
		expect(done).toEqual([]);
	});

	test("so does one that never reached the API", async () => {
		const { done, parts } = browser({
			signOut: () => Promise.reject(new TypeError("no network")),
		});
		await expect(endSession("user-1", parts)).rejects.toThrow(
			"Signing out did not work. Try again."
		);
		expect(done).toEqual([]);
	});

	test("offline it is not tried", async () => {
		const { done, parts } = browser({ isOnline: () => false });
		await expect(endSession("user-1", parts)).rejects.toThrow("offline");
		expect(done).toEqual([]);
	});
});
