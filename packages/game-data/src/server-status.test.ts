import { describe, expect, test } from "bun:test";

import {
	isServersClosed,
	SERVERS_CLOSED,
	SERVERS_CLOSED_CODE,
	serverStatusLine,
} from "./server-status";

const REASON_OR_PROMISE = /later|soon|yet|season|because/i;

describe("server status line", () => {
	test("one plain line while play is shut, none while it is open", () => {
		expect(serverStatusLine(false)).toBe("Servers are closed right now");
		expect(serverStatusLine(true)).toBeNull();
	});

	test("the line says nothing about why or when", () => {
		expect(SERVERS_CLOSED).not.toMatch(REASON_OR_PROMISE);
	});

	test("the API's refusal to queue is read by its code", () => {
		const body = { code: SERVERS_CLOSED_CODE, error: SERVERS_CLOSED };
		expect(isServersClosed(403, body)).toBe(true);
		expect(isServersClosed(409, body)).toBe(false);
		expect(isServersClosed(403, { error: "Admin role required" })).toBe(false);
	});
});
