import { describe, expect, test } from "bun:test";

import { parseApplicationsAnswer } from "./application-answers";
import {
	type ApplicationSignals,
	applicationChecks,
	applicationCheckWords,
	applicationLimitsOf,
	applicationProblem,
	applicationState,
	DEFAULT_APPLICATION_LIMITS,
	httpsLink,
	parseApplicationInput,
	parseApplicationLimits,
} from "./applications";

// Who may apply as staff or creator. Example data only.

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const LIMITS = DEFAULT_APPLICATION_LIMITS.mod;

const signals = (over: Partial<ApplicationSignals> = {}) => ({
	accountMadeAt: NOW - 200 * DAY,
	banEndsAt: null,
	playedSeconds: 50 * 3600,
	...over,
});

const stateOf = (
	over: Partial<ApplicationSignals> = {},
	applications: Parameters<typeof applicationState>[0]["applications"] = [],
	limits = LIMITS
) =>
	applicationState({
		applications,
		checks: applicationChecks(signals(over), limits, NOW),
		limits,
		now: NOW,
		role: "mod",
	});

describe("an application's needs", () => {
	test("are met with the hours, the account age and no ban", () => {
		expect(
			applicationChecks(signals(), LIMITS, NOW).map((check) => check.met)
		).toEqual([true, true, true]);
		expect(stateOf()).toEqual({ kind: "ready" });
	});

	test("each one alone keeps the form shut", () => {
		for (const over of [
			{ playedSeconds: LIMITS.hours * 3600 - 1 },
			{ accountMadeAt: NOW - LIMITS.accountDays * DAY + 1 },
			{ accountMadeAt: null },
			{ banEndsAt: Number.POSITIVE_INFINITY },
			{ banEndsAt: NOW - LIMITS.banDays * DAY + 1 },
		]) {
			expect(stateOf(over)).toEqual({ kind: "needs" });
		}
	});

	test("an old ban counts no more, and a need of 0 is left out", () => {
		expect(stateOf({ banEndsAt: NOW - LIMITS.banDays * DAY })).toEqual({
			kind: "ready",
		});
		const none = { ...LIMITS, accountDays: 0, banDays: 0, hours: 0 };
		expect(applicationChecks(signals(), none, NOW)).toEqual([]);
	});

	test("say what is asked and how far the merc is", () => {
		const [hours] = applicationChecks(
			signals({ playedSeconds: 9.9 * 3600 }),
			LIMITS,
			NOW
		);
		expect(hours && applicationCheckWords(hours)).toEqual({
			label: "20 hours played on Renown",
			stand: "You played 9 hours. 11 to go.",
		});
	});
});

describe("where a merc stands", () => {
	const answered = (agoDays: number, role: "creator" | "mod" = "mod") => ({
		answeredAt: new Date(NOW - agoDays * DAY).toISOString(),
		role,
		status: "declined" as const,
	});

	test("one that waits, for any role, keeps every form shut", () => {
		expect(
			stateOf({}, [{ answeredAt: null, role: "creator", status: "open" }])
		).toEqual({ kind: "pending" });
	});

	test("an answer starts the waiting time of its own role", () => {
		expect(stateOf({}, [answered(5)])).toEqual({
			kind: "waiting",
			until: new Date(NOW + (LIMITS.waitDays - 5) * DAY).toISOString(),
		});
		expect(stateOf({}, [answered(LIMITS.waitDays)])).toEqual({ kind: "ready" });
		expect(stateOf({}, [answered(5, "creator")])).toEqual({ kind: "ready" });
	});

	test("a shut role takes none", () => {
		const shut = { ...LIMITS, open: false };
		expect(stateOf({}, [], shut)).toEqual({ kind: "closed" });
		// Not "apply again on" a day it may be shut still.
		expect(stateOf({}, [answered(5)], shut)).toEqual({ kind: "closed" });
		expect(
			stateOf({}, [{ answeredAt: null, role: "mod", status: "open" }], shut)
		).toEqual({ kind: "pending" });
	});
});

describe("what a merc sends", () => {
	const text = "I am online most evenings and I know the rules well.";

	test("is cleaned, and only a creator's has a link", () => {
		expect(
			parseApplicationInput({
				role: "mod",
				text: `  ${text}\r\n`,
				work: "https://example.test/",
			})
		).toEqual({ role: "mod", text, work: null });
		expect(
			parseApplicationInput({
				role: "creator",
				text,
				work: "https://example.test/maps",
			})?.work
		).toBe("https://example.test/maps");
	});

	test("is refused when short, long, for no role or without the link", () => {
		for (const bad of [
			null,
			{ role: "admin", text },
			{ role: "mod", text: "Pick me" },
			{ role: "mod", text: "a".repeat(1501) },
			{ role: "creator", text, work: "javascript:alert(1)" },
		]) {
			expect(parseApplicationInput(bad)).toBeNull();
		}
		expect(applicationProblem({ role: "creator", text, work: "" })).toBe(
			"Add a link to your work. It starts with https://"
		);
	});

	test("a link is https with a host and no name or password", () => {
		expect(httpsLink("http://example.test/", 300)).toBeNull();
		expect(httpsLink("https://ada:pw@example.test/", 300)).toBeNull();
		expect(httpsLink("https://localhost/", 300)).toBeNull();
		expect(httpsLink(" https://example.test/a ", 300)).toBe(
			"https://example.test/a"
		);
	});
});

describe("the limits", () => {
	test("are whole numbers in their range", () => {
		expect(parseApplicationLimits(LIMITS)).toEqual(LIMITS);
		for (const bad of [
			{ ...LIMITS, hours: -1 },
			{ ...LIMITS, hours: 1.5 },
			{ ...LIMITS, waitDays: 366 },
			{ ...LIMITS, open: "yes" },
		]) {
			expect(parseApplicationLimits(bad)).toBeNull();
		}
	});

	test("a role with none, or a broken one, has the defaults", () => {
		const creator = { ...DEFAULT_APPLICATION_LIMITS.creator, hours: 3 };
		expect(applicationLimitsOf({ creator, mod: { hours: 1 } })).toEqual({
			creator,
			mod: LIMITS,
		});
		expect(applicationLimitsOf(null)).toEqual({
			...DEFAULT_APPLICATION_LIMITS,
		});
	});
});

test("an answer that is not one reads as null", () => {
	expect(parseApplicationsAnswer({ error: "no" })).toBeNull();
	expect(parseApplicationsAnswer({ applications: [], roles: [] })).toEqual({
		applications: [],
		roles: [],
	});
});
