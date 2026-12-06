import { describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";

import type { AppEnv } from "./http";
import {
	CLIENT_IP_HEADER,
	createClientIp,
	parseClientIp,
	UNKNOWN_CLIENT_IP,
} from "./lib/client-ip";

// The limiter key of a request, read through a real Hono app so the headers
// arrive as they do in the API. Example data only: every address is from a
// documentation range (RFC 5737, RFC 3849).

const IPV4 = "203.0.113.7";
const IPV6 = "2001:db8::7";

/** An app whose one route answers the limiter key of the request. */
function reader(warn?: (message: string) => void) {
	const warnings: string[] = [];
	const read = createClientIp(warn ?? ((message) => warnings.push(message)));
	const app = new Hono<AppEnv>().get("/", (c) => c.text(read(c)));
	return {
		async key(headers: HeadersInit = {}): Promise<string> {
			return await (await app.request("/", { headers })).text();
		},
		warnings,
	};
}

/** Header values that are not one address literal. */
const NOT_AN_ADDRESS = [
	"",
	"unknown",
	"renown.tf",
	"localhost",
	// A port, with and without brackets.
	"203.0.113.7:443",
	"[2001:db8::7]",
	"[2001:db8::7]:443",
	"::ffff:203.0.113.7:80",
	// A list, as X-Forwarded-For carries one.
	"203.0.113.7, 198.51.100.9",
	"203.0.113.7,198.51.100.9",
	"203.0.113.7 198.51.100.9",
	// A range, a zone, and spellings that only some parsers take.
	"203.0.113.0/24",
	"2001:db8::7/64",
	"fe80::1%eth0",
	"fe80::1%25eth0",
	"203.0.113",
	"203.0.113.7.1",
	"203.0.113.7.",
	"203.0.113.256",
	"127.1",
	"2130706433",
	"0x7f.0.0.1",
	"2001:db8::7::1",
	"2001:db8:::7",
	"1".repeat(500),
];

describe("parseClientIp", () => {
	test("an IPv4 or IPv6 address gives itself", () => {
		for (const address of [
			IPV4,
			IPV6,
			"::1",
			"2001:db8:0:0:0:0:0:7",
			"::ffff:203.0.113.7",
		]) {
			expect(parseClientIp(address)).toBe(address);
		}
	});

	test("spaces around the address are dropped", () => {
		expect(parseClientIp(`  ${IPV4}\t`)).toBe(IPV4);
		expect(parseClientIp(` ${IPV6} `)).toBe(IPV6);
	});

	test("anything else is refused", () => {
		expect(parseClientIp(undefined)).toBeNull();
		expect(parseClientIp("   ")).toBeNull();
		for (const value of NOT_AN_ADDRESS) {
			expect(`${value} ${parseClientIp(value)}`).toBe(`${value} null`);
		}
	});
});

describe("The limiter key of a request", () => {
	test("is the address in X-Renown-Client-IP, IPv4 or IPv6", async () => {
		const { key, warnings } = reader();
		expect(CLIENT_IP_HEADER).toBe("x-renown-client-ip");
		expect(await key({ [CLIENT_IP_HEADER]: IPV4 })).toBe(IPV4);
		expect(await key({ [CLIENT_IP_HEADER]: IPV6 })).toBe(IPV6);
		// Header names have no case.
		expect(await key({ "X-Renown-Client-IP": IPV4 })).toBe(IPV4);
		expect(warnings).toEqual([]);
	});

	test("is the shared key when the header is missing", async () => {
		const { key } = reader();
		expect(UNKNOWN_CLIENT_IP).toBe("unknown");
		expect(await key()).toBe("unknown");
	});

	test("is the shared key when the header is not one address", async () => {
		const { key } = reader();
		const keys = await Promise.all(
			NOT_AN_ADDRESS.map(
				async (value) => `${value} ${await key({ [CLIENT_IP_HEADER]: value })}`
			)
		);
		expect(keys).toEqual(NOT_AN_ADDRESS.map((value) => `${value} unknown`));
	});

	test("is the shared key when the header comes twice", async () => {
		const { key } = reader();
		const headers = new Headers();
		headers.append(CLIENT_IP_HEADER, IPV4);
		headers.append(CLIENT_IP_HEADER, "198.51.100.9");
		expect(await key(headers)).toBe("unknown");
	});

	test("never comes from X-Real-IP, X-Forwarded-For or another address header", async () => {
		const { key } = reader();
		const forged = {
			"cf-connecting-ip": "198.51.100.3",
			forwarded: "for=198.51.100.4",
			"true-client-ip": "198.51.100.5",
			"x-client-ip": "198.51.100.6",
			"x-forwarded-for": "198.51.100.2, 192.0.2.1",
			"x-real-ip": "198.51.100.1",
		};
		// Alone they give the shared key: there is no fallback.
		expect(await key(forged)).toBe("unknown");
		const alone = await Promise.all(
			Object.entries(forged).map(([name, value]) => key({ [name]: value }))
		);
		expect(alone).toEqual(Object.keys(forged).map(() => "unknown"));
		// Beside the proxy's header they change nothing.
		expect(await key({ ...forged, [CLIENT_IP_HEADER]: IPV4 })).toBe(IPV4);
		expect(await key({ ...forged, [CLIENT_IP_HEADER]: IPV6 })).toBe(IPV6);
		// An invalid proxy header does not fall back to them either.
		expect(
			await key({ ...forged, [CLIENT_IP_HEADER]: "203.0.113.7:443" })
		).toBe("unknown");
	});
});

describe("The report of a missing or invalid header", () => {
	test("is written once, not per request", async () => {
		const { key, warnings } = reader();
		await key();
		await key({ "x-real-ip": "198.51.100.1" });
		await key({ [CLIENT_IP_HEADER]: "not-an-address" });
		await key({ [CLIENT_IP_HEADER]: IPV4 });
		await key();
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toContain(CLIENT_IP_HEADER);
		expect(warnings[0]).toContain("no x-renown-client-ip header");
	});

	test("does not repeat what the request sent", async () => {
		const { key, warnings } = reader();
		await key({
			[CLIENT_IP_HEADER]: "forged-value-1",
			"x-forwarded-for": "198.51.100.2",
			"x-real-ip": "198.51.100.1",
		});
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toContain("an invalid x-renown-client-ip header");
		expect(warnings[0]).not.toContain("forged-value-1");
		expect(warnings[0]).not.toContain("198.51.100");
	});

	test("goes to console.warn when no other log is given", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => undefined);
		try {
			const app = new Hono<AppEnv>();
			const read = createClientIp();
			app.get("/", (c) => c.text(read(c)));
			await app.request("/");
			await app.request("/");
			expect(warn).toHaveBeenCalledTimes(1);
		} finally {
			warn.mockRestore();
		}
	});
});
