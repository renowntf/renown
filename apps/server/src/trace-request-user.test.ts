import { expect, test } from "bun:test";

import { createIdentifyUser } from "./trace/request-user";

// What a request's log line says about the merc who made it. Example data
// only: the account and the session are made up.

const SESSION = {
	session: {
		createdAt: new Date("2026-12-01T12:00:00.000Z"),
		expiresAt: new Date("2027-01-01T12:00:00.000Z"),
		id: "example-session",
		ipAddress: "203.0.113.9",
		userAgent: "ExampleBrowser/1.0",
	},
	user: {
		createdAt: new Date("2026-11-01T12:00:00.000Z"),
		email: "merc@example.com",
		emailVerified: true,
		id: "user-1",
		image: "https://example.com/merc.png",
		name: "Example Merc",
	},
};

/** The fields put on the log line of one request to `path`. */
async function lineOf(
	path: string,
	readSession: () => Promise<unknown> = async () => SESSION
) {
	const line: Record<string, unknown> = {};
	const log = {
		set: (fields: Record<string, unknown>) => {
			Object.assign(line, fields);
		},
	};
	await createIdentifyUser(readSession)(log, new Headers(), path);
	return line;
}

test("a signed-in request is logged with the account id only", async () => {
	expect(await lineOf("/api/renown/levels")).toEqual({
		user: { id: "user-1" },
		userId: "user-1",
	});
});

test("a visitor and a sign-in request name nobody", async () => {
	expect(await lineOf("/api/renown/levels", async () => null)).toEqual({});
	expect(await lineOf("/api/auth/get-session")).toEqual({});
});

test("a session that cannot be read does not fail the request", async () => {
	const down = () => Promise.reject(new Error("database is down"));
	expect(await lineOf("/api/renown/levels", down)).toEqual({});
});
