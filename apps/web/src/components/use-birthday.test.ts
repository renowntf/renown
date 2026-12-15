import { describe, expect, test } from "bun:test";

import { birthdayPhase, parseBirthdayStatus, takeTurns } from "./use-birthday";

// R-05: the Gifts tab shows the birthday file's real state. There is no
// "Birthdays are not open yet" box: an email account gets the link-Steam
// panel, a failed answer says so with a retry, and loading shows nothing.

const STATUS = parseBirthdayStatus({ cake: [], friends: [] });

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
