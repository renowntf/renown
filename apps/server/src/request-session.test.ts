import { describe, expect, test } from "bun:test";

import { oncePerRequest } from "./request-session";

function requestOf(cookie: string): Request {
	return new Request("http://renown.test/", { headers: { cookie } });
}

describe("a session read once per request", () => {
	test("the log and the route of one request share one read", async () => {
		const reads: (string | null)[] = [];
		const session = oncePerRequest((headers) => {
			reads.push(headers.get("cookie"));
			return Promise.resolve({ user: headers.get("cookie") });
		});
		const { headers } = requestOf("merc-1");
		const both = await Promise.all([session(headers), session(headers)]);
		expect(both).toEqual([{ user: "merc-1" }, { user: "merc-1" }]);
		expect(await session(headers)).toEqual({ user: "merc-1" });
		expect(reads).toEqual(["merc-1"]);
	});

	test("two requests never share, not even with the same cookie", async () => {
		let signedIn = true;
		let reads = 0;
		const session = oncePerRequest(() => {
			reads += 1;
			return Promise.resolve(signedIn ? "merc" : null);
		});
		expect(await session(requestOf("same").headers)).toBe("merc");
		signedIn = false;
		expect(await session(requestOf("same").headers)).toBeNull();
		expect(reads).toBe(2);
	});

	test("a guest is an answer too", async () => {
		let reads = 0;
		const session = oncePerRequest(() => {
			reads += 1;
			return Promise.resolve(null);
		});
		const { headers } = requestOf("");
		expect(await session(headers)).toBeNull();
		expect(await session(headers)).toBeNull();
		expect(reads).toBe(1);
	});

	test("a failed read is made again", async () => {
		let reads = 0;
		const session = oncePerRequest(() => {
			reads += 1;
			return reads === 1
				? Promise.reject(new Error("database away"))
				: Promise.resolve("merc");
		});
		const { headers } = requestOf("merc-1");
		await expect(session(headers)).rejects.toThrow("database away");
		expect(await session(headers)).toBe("merc");
		expect(reads).toBe(2);
	});
});
