import { describe, expect, test } from "bun:test";

import { traceOfWideEvent } from "./trace/trace-drain";
import {
	classifyQuery,
	describeAgent,
	newTraceId,
	scrub,
	scrubText,
	steamId64,
} from "./trace/trace-model";

// The rules every trace event passes before it is stored (trace/): ids, Steam
// ids in one form, and no secret or personal detail kept. Example data only.

describe("Trace ids", () => {
	test("ids are short, prefixed and readable", () => {
		const id = newTraceId("R");
		expect(id).toMatch(/^R-[2-9A-Z]{8}$/);
		expect(id).not.toMatch(/[01OIL]/);
	});

	test("Steam ids in every form staff paste become one", () => {
		expect(steamId64("76561197960287930")).toBe("76561197960287930");
		expect(steamId64("STEAM_0:0:11101")).toBe("76561197960287930");
		expect(steamId64("[U:1:22202]")).toBe("76561197960287930");
		expect(steamId64("hello")).toBeNull();
	});

	test("the search box knows which id it was given", () => {
		expect(classifyQuery("STEAM_0:0:11101")).toEqual({
			type: "steam",
			value: "76561197960287930",
		});
		expect(classifyQuery("r-7kq2m9xd")).toEqual({
			type: "report",
			value: "R-7KQ2M9XD",
		});
		expect(classifyQuery("E-7KQ2M9XD")?.type).toBe("error");
		expect(classifyQuery("MVM_Coaltown-1765700000")?.type).toBe("match");
		expect(classifyQuery("0f8fad5b-d9cb-469f-a165-70867728950e")?.type).toBe(
			"request"
		);
		expect(classifyQuery("a b")).toBeNull();
	});
});

describe("The scrubber", () => {
	test("secret keys are dropped at any depth", () => {
		expect(
			scrub({
				nested: { apiKey: "k", password: "p", score: 3, ticket: "t" },
				session: { id: "s" },
				token: "x",
				wave: 2,
			})
		).toEqual({ nested: { score: 3 }, wave: 2 });
	});

	test("secrets inside text are replaced", () => {
		const text = scrubText(
			"Bearer abc.def ?token=123&x=1 eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2Q merc@example.com 10.0.0.1:27015"
		);
		expect(text).not.toContain("abc.def");
		expect(text).not.toContain("123&");
		expect(text).not.toContain("eyJ");
		expect(text).not.toContain("merc@example.com");
		expect(text).not.toContain("10.0.0.1");
		expect(text).toContain("x=1");
	});

	test("long text and deep objects are cut", () => {
		expect(scrubText("a".repeat(50), 10)).toBe(`${"a".repeat(10)}…`);
		expect(scrub({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({
			a: { b: { c: {} } },
		});
	});

	test("a browser is summed up without its version noise", () => {
		expect(
			describeAgent(
				"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
			)
		).toEqual({ browser: "Safari", device: "phone", os: "iOS" });
	});
});

describe("Request events", () => {
	const base = {
		durationMs: 12.4,
		environment: "production",
		level: "info",
		method: "GET",
		path: "/api/renown/profile",
		requestId: "0f8fad5b-d9cb-469f-a165-70867728950e",
		service: "renown-server",
		status: 200,
		timestamp: "2026-12-14T08:00:00.000Z",
	};

	test("a request keeps who, what and how long, never the session", () => {
		const trace = traceOfWideEvent({
			...base,
			queue: { playlist: "rift" },
			session: { id: "secret-session" },
			user: { email: "m***@example.com", id: "user-1", name: "Merc" },
		});
		expect(trace).toMatchObject({
			durationMs: 12,
			kind: "api",
			level: "info",
			path: "/api/renown/profile",
			requestId: base.requestId,
			status: 200,
			userId: "user-1",
		});
		expect(trace?.data).toEqual({ queue: { playlist: "rift" } });
		expect(JSON.stringify(trace)).not.toContain("secret-session");
		expect(JSON.stringify(trace)).not.toContain("example.com");
	});

	test("a fault keeps its stack", () => {
		const trace = traceOfWideEvent({
			...base,
			error: { message: "boom", name: "Error", stack: "Error: boom\n at x" },
			level: "error",
			status: 500,
		});
		expect(trace).toMatchObject({
			level: "error",
			message: "boom",
			stack: "Error: boom\n at x",
		});
	});

	test("quiet polls are skipped unless they fail", () => {
		const poll = { ...base, path: "/api/renown/server-heartbeat" };
		expect(traceOfWideEvent(poll)).toBeNull();
		expect(traceOfWideEvent({ ...poll, status: 503 })?.level).toBe("error");
		expect(traceOfWideEvent({ ...base, method: "OPTIONS" })).toBeNull();
	});
});
