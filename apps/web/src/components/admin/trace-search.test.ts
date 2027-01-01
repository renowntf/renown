import { describe, expect, test } from "bun:test";

import { ticketTrace, type TraceSearch, traceParams } from "./trace-search";

const ANY: TraceSearch = { days: "7", kinds: [], level: "any", q: "" };

const asked = (search: Partial<TraceSearch>) =>
	Object.fromEntries(traceParams({ ...ANY, ...search }));

describe("The Trace link of a ticket", () => {
	const NOW = Date.parse("2026-12-30T12:00:00.000Z");
	const ticket = {
		createdAt: "2026-12-30T10:00:00.000Z",
		errorId: "E-7KQ2M9XD",
		matchId: "mvm_example-1765700000",
		reportId: "R-7KQ2M9XD",
	};

	test("starts from the report, which brings the error and the match", () => {
		expect(ticketTrace(ticket, NOW)).toEqual({
			href: "/admin/moderation/trace?q=R-7KQ2M9XD",
			id: "R-7KQ2M9XD",
		});
		expect(ticketTrace({ ...ticket, reportId: null }, NOW)?.id).toBe(
			"E-7KQ2M9XD"
		);
		const none = { errorId: null, matchId: null, reportId: null };
		expect(ticketTrace({ ...ticket, ...none }, NOW)).toBeNull();
	});

	test("looks back a month for an older ticket", () => {
		const createdAt = "2026-12-20T10:00:00.000Z";
		expect(ticketTrace({ ...ticket, createdAt }, NOW)?.href).toBe(
			"/admin/moderation/trace?q=R-7KQ2M9XD&td=30"
		);
	});
});

describe("What the Trace section asks the API", () => {
	test("each level choice asks for the levels it shows", () => {
		expect(asked({ level: "any" })).toEqual({ days: "7" });
		expect(asked({ level: "error" })).toEqual({ days: "7", level: "error" });
		expect(asked({ level: "warn" })).toEqual({
			days: "7",
			level: "warn,error",
		});
	});

	test("the id is asked without the spaces around it, the kinds as a list", () => {
		expect(
			asked({ days: "1", kinds: ["api", "web"], q: " R-7KQ2M9XD " })
		).toEqual({ days: "1", kind: "api,web", q: "R-7KQ2M9XD" });
	});
});
