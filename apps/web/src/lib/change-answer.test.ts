import { describe, expect, test } from "bun:test";

import {
	changeAndRead,
	isLost,
	isSignedOut,
	RefusedCall,
	sendFirstCode,
	sendNewPassword,
	sendSignInCode,
} from "./change-answer";

const LOST = new Error("Could not reach Renown.");
const WRONG_CODE = new RefusedCall("Invalid code", 401, "INVALID_CODE");
const ALREADY = new RefusedCall("This account already has one", 409);
const NO_COOKIE = new RefusedCall(
	"Invalid two factor cookie",
	401,
	"INVALID_TWO_FACTOR_COOKIE"
);

const fails = (error: Error) => () => Promise.reject(error);
const works = () => Promise.resolve();
const says = (answer: boolean) => () => Promise.resolve(answer);

test("only a plain no is an answer", () => {
	expect(isLost(LOST)).toBe(true);
	expect(isLost(new RefusedCall("Bad gateway", 502))).toBe(true);
	expect(isLost(ALREADY)).toBe(false);
	expect(isSignedOut(new RefusedCall("Unauthorized", 401))).toBe(true);
	expect(isSignedOut(ALREADY)).toBe(false);
	expect(isSignedOut(LOST)).toBe(false);
});

describe("a change and what is there after it", () => {
	const reader = (now: string[] | undefined) => {
		const calls = { reads: 0 };
		return {
			calls,
			read: () => {
				calls.reads += 1;
				return Promise.resolve(now);
			},
		};
	};
	const isGone = (now: string[]) => !now.includes("key");

	test("a change that worked is read once", async () => {
		const { calls, read } = reader([]);
		await changeAndRead({ change: works, isDone: isGone, read });
		expect(calls.reads).toBe(1);
	});

	test("a lost answer counts when the change is there", async () => {
		const { calls, read } = reader([]);
		await changeAndRead({ change: fails(LOST), isDone: isGone, read });
		expect(calls.reads).toBe(1);
	});

	test("a change that is not there says why, and is read too", async () => {
		const { calls, read } = reader(["key"]);
		await expect(
			changeAndRead({ change: fails(LOST), isDone: isGone, read })
		).rejects.toBe(LOST);
		expect(calls.reads).toBe(1);
	});

	test("without a read nobody knows, so it is not done", async () => {
		const { read } = reader(undefined);
		await expect(
			changeAndRead({ change: fails(LOST), isDone: isGone, read })
		).rejects.toBe(LOST);
	});
});

describe("the first code of a new authenticator", () => {
	test("a lost answer shows the recovery codes when the app is on", async () => {
		const memory = { isLost: false };
		await sendFirstCode({ isOn: says(true), memory, send: fails(LOST) });
		expect(memory.isLost).toBe(true);
	});

	test("the next try finds out when the first could not ask", async () => {
		const memory = { isLost: false };
		await expect(
			sendFirstCode({ isOn: says(false), memory, send: fails(LOST) })
		).rejects.toBe(LOST);
		await sendFirstCode({ isOn: says(true), memory, send: fails(ALREADY) });
	});

	test("an app set up somewhere else has other recovery codes", async () => {
		await expect(
			sendFirstCode({
				isOn: says(true),
				memory: { isLost: false },
				send: fails(ALREADY),
			})
		).rejects.toBe(ALREADY);
	});

	test("a wrong code stays a wrong code", async () => {
		const memory = { isLost: false };
		await expect(
			sendFirstCode({ isOn: says(true), memory, send: fails(WRONG_CODE) })
		).rejects.toBe(WRONG_CODE);
		expect(memory.isLost).toBe(false);
	});
});

describe("a new password", () => {
	const USED = new RefusedCall("Invalid token", 400, "INVALID_TOKEN");

	test("a link refused after a lost answer may have saved it", async () => {
		const memory = { isLost: false };
		await expect(sendNewPassword(fails(LOST), memory)).rejects.toBe(LOST);
		await expect(sendNewPassword(fails(USED), memory)).rejects.toThrow(
			"Your new password may be saved already."
		);
	});

	test("an old link says so, and another refusal keeps its words", async () => {
		const memory = { isLost: false };
		const short = new RefusedCall("Password too short", 400);
		await expect(sendNewPassword(fails(short), memory)).rejects.toBe(short);
		await expect(sendNewPassword(fails(USED), memory)).rejects.toThrow(
			"That link is too old or was used already. Ask for a new one."
		);
		await sendNewPassword(works, memory);
	});
});

describe("the code of a sign-in", () => {
	test("a lost answer that signed the browser in is a sign-in", async () => {
		await sendSignInCode(fails(LOST), says(true));
		await sendSignInCode(fails(ALREADY), says(true));
		await sendSignInCode(fails(NO_COOKIE), says(true));
	});

	test("a wrong code never asks", async () => {
		await expect(
			sendSignInCode(fails(WRONG_CODE), fails(new Error("asked")) as never)
		).rejects.toBe(WRONG_CODE);
	});

	test("a used or old sign-in says what to do", async () => {
		await expect(sendSignInCode(fails(NO_COOKIE), says(false))).rejects.toThrow(
			"This sign-in has ended. Press Back and sign in again."
		);
		await expect(sendSignInCode(fails(LOST), says(false))).rejects.toBe(LOST);
	});
});
