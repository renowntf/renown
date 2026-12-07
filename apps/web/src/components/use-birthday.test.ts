import { describe, expect, test } from "bun:test";

import { birthdayPhase, parseBirthdayStatus } from "./use-birthday";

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
