import { describe, expect, test } from "bun:test";

import {
	birthdayPhase,
	birthdaySent,
	parseBirthdayStatus,
	shareInFlight,
	takeTurns,
} from "./use-birthday";

// R-05: the Gifts tab shows the birthday file's real state. There is no
// "Birthdays are not open yet" box: an email account gets the link-Steam
// panel, a failed answer says so with a retry, and loading shows nothing.

const STATUS = parseBirthdayStatus({ cake: [], friends: [] });

describe("a slice of cake that was not sent", () => {
	test("a refusal keeps the API's reason; an outage has none", () => {
		const error = "You have sent 10 slices today";
		expect(birthdaySent(409, { error })).toEqual({ refusal: error });
		expect(birthdaySent(503, { error: "Down" })).toEqual({ refusal: null });
		expect(birthdaySent(200, "not a status")).toEqual({ refusal: null });
		const sent = birthdaySent(200, { cake: [], friends: [] });
		expect("status" in sent).toBe(true);
	});
});

describe("birthday phase", () => {
	test("each answer has its own phase", () => {
		const base = {
			authenticated: true,
			failed: false,
			status: null,
			steam: null,
		};
		expect(birthdayPhase({ ...base, authenticated: false })).toBe("guest");
		expect(birthdayPhase(base)).toBe("loading");
		expect(birthdayPhase({ ...base, failed: true })).toBe("failed");
		expect(birthdayPhase({ ...base, steam: "birthday" })).toBe("steam");
		expect(birthdayPhase({ ...base, status: STATUS })).toBe("ready");
	});

	test("a Steam-required answer is never a failure", () => {
		expect(
			birthdayPhase({
				authenticated: true,
				failed: true,
				status: null,
				steam: "birthday",
			})
		).toBe("steam");
	});
});

describe("birthday calls take turns", () => {
	test("a slow unwrap is answered before the slice sent after it", async () => {
		const inTurn = takeTurns();
		const log: string[] = [];
		const slow = Promise.withResolvers<void>();
		const unwrap = inTurn(async () => {
			log.push("unwrap asked");
			await slow.promise;
			log.push("unwrap answered");
		});
		const slice = inTurn(async () => {
			log.push("slice asked");
		});
		await Promise.resolve();
		slow.resolve();
		await Promise.all([unwrap, slice]);
		expect(log).toEqual(["unwrap asked", "unwrap answered", "slice asked"]);
	});

	test("a call that fails does not hold up the next one", async () => {
		const inTurn = takeTurns();
		const broken = inTurn(() => Promise.reject(new Error("offline")));
		const next = inTurn(() => Promise.resolve("ok"));
		await expect(broken).rejects.toThrow("offline");
		expect(await next).toBe("ok");
	});
});

// R-30: Play's notice and the tab marks open together and read one answer.
describe("one question on its way", () => {
	test("two who ask together share it, and a later one asks again", async () => {
		let asked = 0;
		const ask = shareInFlight(() => {
			asked += 1;
			return Promise.resolve(asked);
		});
		expect(await Promise.all([ask(), ask()])).toEqual([1, 1]);
		expect(await ask()).toBe(2);
	});

	test("a failed one is not kept", async () => {
		let asked = 0;
		const ask = shareInFlight(() => {
			asked += 1;
			return asked === 1
				? Promise.reject(new Error("offline"))
				: Promise.resolve("ok");
		});
		await expect(ask()).rejects.toThrow("offline");
		expect(await ask()).toBe("ok");
	});
});
