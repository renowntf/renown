import { describe, expect, test } from "bun:test";

import {
	CONFIRM_ACTION_PATTERN,
	confirmActions,
	parseSecondStepAsk,
	parseSecondStepStatus,
	SECOND_STEP_CODES,
	STAFF_STEP_NOTICE,
	staffStepPhase,
} from "../src/index";

const DAY = 86_400_000;

describe("two-step sign-in: the notice", () => {
	const notice = {
		closesAt: "2026-12-26T00:00:00.000Z",
		startsAt: "2026-12-23T00:00:00.000Z",
	};
	const start = Date.parse(notice.startsAt);

	test("off, then three days of notice, then closed", () => {
		expect(staffStepPhase(start, null)).toBe("off");
		expect(staffStepPhase(start - 1, notice)).toBe("off");
		expect(staffStepPhase(start, notice)).toBe("notice");
		expect(staffStepPhase(start + 3 * DAY - 1, notice)).toBe("notice");
		expect(staffStepPhase(start + 3 * DAY, notice)).toBe("closed");
	});

	test("the live notice, when set, gives at least three days", () => {
		if (STAFF_STEP_NOTICE) {
			const { closesAt, startsAt } = STAFF_STEP_NOTICE;
			expect(Date.parse(closesAt) - Date.parse(startsAt)).toBeGreaterThanOrEqual(
				3 * DAY
			);
		}
	});
});

describe("two-step sign-in: what the site reads", () => {
	test("a refusal asks for a step only with a 403 and a known code", () => {
		const { confirm } = SECOND_STEP_CODES;
		expect(
			parseSecondStepAsk(403, { action: "role:abc", code: confirm })
		).toEqual({ action: "role:abc", code: confirm });
		expect(parseSecondStepAsk(403, { code: confirm })).toEqual({
			action: null,
			code: confirm,
		});
		expect(parseSecondStepAsk(403, { action: "<b>", code: confirm })).toEqual({
			action: null,
			code: confirm,
		});
		expect(parseSecondStepAsk(401, { code: confirm })).toBeNull();
		expect(parseSecondStepAsk(403, { code: "steam_required" })).toBeNull();
		expect(parseSecondStepAsk(403, { error: "Admin role required" })).toBeNull();
		expect(parseSecondStepAsk(403, null)).toBeNull();
	});

	test("every action that asks each time can be confirmed", () => {
		for (const action of [
			confirmActions.email,
			confirmActions.methods,
			confirmActions.reset("665f1c2ab3d4e5f60718293a"),
			confirmActions.role("665f1c2ab3d4e5f60718293a"),
			confirmActions.serverAdmin("76561198000000001"),
		]) {
			expect(action).toMatch(CONFIRM_ACTION_PATTERN);
		}
	});

	test("the status answer keeps known fields only", () => {
		expect(parseSecondStepStatus({ passed: true })).toBeNull();
		expect(
			parseSecondStepStatus({
				codesLeft: "10",
				methods: { app: "yes", passkeys: -1 },
				passed: 1,
			})
		).toEqual({
			codesLeft: null,
			hasPassword: false,
			methods: { app: false, passkeys: 0 },
			passed: false,
			signInAgain: false,
		});
	});
});
