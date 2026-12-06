import { describe, expect, test } from "bun:test";

import {
	ada,
	admin,
	ben,
	cal,
	database,
	openStream,
	request,
	say,
	signIn,
	streamLimits,
	type TestMerc,
	useChatRoutes,
} from "./chat-routes-harness";
import { CLIENT_IP_HEADER } from "./lib/client-ip";

// The three limiters that key on the visitor's address (chat lines, event
// streams, xpromo clicks) take it only from the edge proxy's header. A
// visitor who sends X-Real-IP or X-Forwarded-For gets no new limit, and
// without the proxy's header everyone shares one. Example data only: every
// address is from a documentation range (RFC 5737, RFC 3849).

useChatRoutes();

/** What a visitor can send on their own; a new address on every call. */
let forgedCount = 0;
function forged(): Record<string, string> {
	forgedCount = (forgedCount % 250) + 1;
	return {
		"x-forwarded-for": `192.0.2.${forgedCount}, 203.0.113.${forgedCount}`,
		"x-real-ip": `192.0.2.${forgedCount}`,
	};
}

/** The headers of a visitor at `address`, as the proxy passes them on. */
function proxied(address: string): Record<string, string> {
	return { ...forged(), [CLIENT_IP_HEADER]: address };
}

/** Five mercs with a Steam account: one more than an address may post. */
function fiveMercs(): TestMerc[] {
	const extra: TestMerc[] = [1, 2].map((index) => ({
		id: `chat-forge-${index}`,
		name: `Example Forge ${index}`,
		steamId: `7656119800000902${index}`,
	}));
	database.seed("account", [
		...database.documents("account"),
		...extra.map((merc) => ({
			accountId: merc.steamId,
			providerId: "steam",
			userId: merc.id,
		})),
	]);
	return [ada, ben, cal, ...extra];
}

/**
 * Posts one line per merc at the same moment, each with its own headers,
 * and answers the statuses. An address may post 4 lines in 2 seconds.
 */
async function postAs(
	mercs: TestMerc[],
	headers: (index: number) => Record<string, string>
): Promise<number[]> {
	const statuses: number[] = [];
	for (const [index, merc] of mercs.entries()) {
		signIn(merc);
		// biome-ignore lint/performance/noAwaitInLoops: each line follows the last
		const { response } = await say(`line ${index}`, {}, headers(index));
		statuses.push(response.status);
	}
	return statuses;
}

describe("Chat lines: where the address limit takes its key", () => {
	test("a forged X-Real-IP or X-Forwarded-For gets no new limit", async () => {
		const mercs = fiveMercs();
		const statuses = await postAs(mercs, () => proxied("198.51.100.10"));
		expect(statuses).toEqual([201, 201, 201, 201, 429]);
		// The same merc passes at once from another address the proxy reports.
		const other = await say("line 4", {}, proxied("198.51.100.11"));
		expect(other.response.status).toBe(201);
	});

	test("without the proxy's header all visitors share one limit", async () => {
		const statuses = await postAs(fiveMercs(), forged);
		expect(statuses).toEqual([201, 201, 201, 201, 429]);
		const known = await say("line 4", {}, proxied("198.51.100.12"));
		expect(known.response.status).toBe(201);
	});

	test("an invalid X-Renown-Client-IP joins that shared limit", async () => {
		const invalid = [
			"198.51.100.13:443",
			"198.51.100.14, 198.51.100.15",
			"[2001:db8::13]",
			"not-an-address",
		];
		const statuses = await postAs(fiveMercs(), (index) =>
			index < invalid.length
				? { ...forged(), [CLIENT_IP_HEADER]: invalid[index] ?? "" }
				: forged()
		);
		expect(statuses).toEqual([201, 201, 201, 201, 429]);
	});

	test("an IPv6 address is a key of its own", async () => {
		const statuses = await postAs(fiveMercs(), () => proxied("2001:db8::10"));
		expect(statuses).toEqual([201, 201, 201, 201, 429]);
		const other = await say("line 4", {}, proxied("2001:db8::11"));
		expect(other.response.status).toBe(201);
	});
});

describe("Event streams: where the address limit takes its key", () => {
	/** Opens one stream per merc and answers the status of one more. */
	async function fillAndOpenOneMore(
		headers: () => Record<string, string>
	): Promise<number> {
		streamLimits.perAddress = 3;
		for (const merc of [ada, ben, cal]) {
			signIn(merc);
			// biome-ignore lint/performance/noAwaitInLoops: each stream follows the last
			const stream = await openStream("chat", { headers: headers() });
			expect(stream.response.status).toBe(200);
		}
		signIn(admin, "admin");
		const over = await request("/api/renown/events?topics=chat", {
			headers: headers(),
		});
		return over.status;
	}

	test("a forged X-Real-IP or X-Forwarded-For gets no new limit", async () => {
		expect(await fillAndOpenOneMore(() => proxied("198.51.100.20"))).toBe(429);
		const other = await openStream("chat", {
			headers: proxied("198.51.100.21"),
		});
		expect(other.response.status).toBe(200);
	});

	test("without the proxy's header all visitors share one limit", async () => {
		expect(await fillAndOpenOneMore(forged)).toBe(429);
		const known = await openStream("chat", {
			headers: proxied("198.51.100.22"),
		});
		expect(known.response.status).toBe(200);
	});

	test("guests without the proxy's header are one guest", async () => {
		signIn(null);
		for (let index = 0; index < streamLimits.perUser; index += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: each stream follows the last
			const stream = await openStream("chat", { headers: forged() });
			expect(stream.response.status).toBe(200);
		}
		const over = await request("/api/renown/events?topics=chat", {
			headers: forged(),
		});
		expect(over.status).toBe(429);
		// A guest the proxy reports has their own count.
		const known = await openStream("chat", {
			headers: proxied("198.51.100.23"),
		});
		expect(known.response.status).toBe(200);
	});
});

describe("Xpromo clicks: where the limit takes its key", () => {
	/** The limit as the manual states it (xpromo.mdx): 30 clicks a minute. */
	const CLICKS_PER_MINUTE = 30;

	async function click(headers: Record<string, string>): Promise<number> {
		const response = await request("/api/renown/xpromo/click", {
			body: JSON.stringify({ campaign: "evergreen", surface: "renown-footer" }),
			headers: { "content-type": "application/json", ...headers },
			method: "POST",
		});
		return response.status;
	}

	/** The statuses of one click over the limit, each with its own headers. */
	async function clickPastLimit(
		headers: () => Record<string, string>
	): Promise<number[]> {
		const statuses: number[] = [];
		for (let index = 0; index <= CLICKS_PER_MINUTE; index += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: each click follows the last
			statuses.push(await click(headers()));
		}
		return statuses;
	}

	const passedThenRefused = [
		...Array.from({ length: CLICKS_PER_MINUTE }, () => 204),
		429,
	];

	test("a forged X-Real-IP or X-Forwarded-For gets no new limit", async () => {
		const statuses = await clickPastLimit(() => proxied("198.51.100.30"));
		expect(statuses).toEqual(passedThenRefused);
		expect(await click(proxied("198.51.100.31"))).toBe(204);
	});

	test("without the proxy's header all visitors share one limit", async () => {
		expect(await clickPastLimit(forged)).toEqual(passedThenRefused);
		// An invalid header is in the same count.
		expect(
			await click({ ...forged(), [CLIENT_IP_HEADER]: "198.51.100.32:443" })
		).toBe(429);
		expect(await click(proxied("198.51.100.33"))).toBe(204);
	});
});
