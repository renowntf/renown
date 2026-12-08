import { describe, expect, test } from "bun:test";

import {
	bestRegionWithinLimits,
	bestWithinLimits,
	clampPingLimit,
	DEFAULT_MATCHMAKING_SETTINGS,
	DEFAULT_PING_LIMIT,
	effectivePingLimit,
	isPartyInviteMode,
	isPingLimit,
	memberOverLimit,
	PING_LIMIT_MAX,
	PING_LIMIT_MIN,
	PING_LIMIT_TICKS,
	pingLimitBlock,
	pingLimitLabel,
	readMatchmakingSettings,
	regionsWithinLimit,
	serverPassesLimits,
} from "../src/matchmaking-settings";
import { probeUrlFor } from "../src/ping-sources";

// Example mercs and pings only.

describe("matchmaking settings", () => {
	test("a ping limit is a whole ms from 25 to 350", () => {
		expect([PING_LIMIT_MIN, PING_LIMIT_MAX, DEFAULT_PING_LIMIT]).toEqual([
			25, 350, 150,
		]);
		expect(isPingLimit(25)).toBe(true);
		expect(isPingLimit(350)).toBe(true);
		expect(isPingLimit(24)).toBe(false);
		expect(isPingLimit(351)).toBe(false);
		expect(isPingLimit(176.5)).toBe(false);
		expect(isPingLimit(null)).toBe(false);
		expect(PING_LIMIT_TICKS[0]).toBe(25);
		expect(PING_LIMIT_TICKS.at(-1)).toBe(350);
		expect(clampPingLimit(10)).toBe(25);
		expect(clampPingLimit(176.4)).toBe(176);
		expect(clampPingLimit(900)).toBe(350);
		expect(clampPingLimit(Number.NaN)).toBe(150);
	});

	test("off means the default tolerance", () => {
		expect(effectivePingLimit(null)).toBe(150);
		expect(effectivePingLimit(undefined)).toBe(150);
		expect(effectivePingLimit(80)).toBe(80);
		expect(pingLimitLabel(176)).toBe("Ping limit 176");
		expect(pingLimitLabel(null)).toBe("Ping limit off");
	});

	test("stored settings fall back to the default field by field", () => {
		expect(readMatchmakingSettings(null)).toEqual(DEFAULT_MATCHMAKING_SETTINGS);
		expect(
			readMatchmakingSettings({
				ignoreInvites: true,
				inviteMode: "request",
				pingLimit: 176,
			})
		).toEqual({
			autoQueue: false,
			ignoreInvites: true,
			inviteMode: "request",
			pingLimit: 176,
		});
		expect(readMatchmakingSettings({ autoQueue: true }).autoQueue).toBe(true);
		expect(readMatchmakingSettings({ autoQueue: "yes" }).autoQueue).toBe(false);
		expect(
			readMatchmakingSettings({
				ignoreInvites: "yes",
				inviteMode: "open",
				pingLimit: 9000,
			})
		).toEqual(DEFAULT_MATCHMAKING_SETTINGS);
		expect(isPartyInviteMode("invite_only")).toBe(true);
		expect(isPartyInviteMode("anyone")).toBe(false);
	});

	test("regions within a limit", () => {
		const pings = { "eu-central": 44, "us-east": 147, "us-west": 213 };
		expect(regionsWithinLimit(pings, 176)).toEqual(["eu-central", "us-east"]);
		expect(regionsWithinLimit(pings, null)).toEqual(["eu-central", "us-east"]);
		expect(regionsWithinLimit(pings, 25)).toEqual([]);
		expect(regionsWithinLimit(null, 350)).toEqual([]);
	});

	test("a server passes only when every member with data is within their own limit", () => {
		const near = { pingLimit: 80, pings: { "eu-central": 30, "us-east": 110 } };
		const far = { pingLimit: 350, pings: { "eu-central": 300, "us-east": 90 } };
		const blind = { pingLimit: 25, pings: null };
		expect(serverPassesLimits([near, far, blind], "eu-central")).toBe(true);
		// The first merc pings US East at 110, over their own 80.
		expect(serverPassesLimits([near, far, blind], "us-east")).toBe(false);
		expect(memberOverLimit(near, "us-east")).toBe(true);
		expect(memberOverLimit(far, "us-east")).toBe(false);
		// A region nobody measured, and a server that does not say where.
		expect(serverPassesLimits([near, far], "ap-southeast")).toBe(true);
		expect(serverPassesLimits([near, far], null)).toBe(true);
		// Off is 150 ms.
		expect(serverPassesLimits([{ pings: { "us-east": 151 } }], "us-east")).toBe(
			false
		);
	});

	test("the best region passes everyone and has the lowest worst ping", () => {
		const a = { pingLimit: null, pings: { "eu-central": 40, "us-east": 120 } };
		const b = { pingLimit: 200, pings: { "eu-central": 140, "us-east": 60 } };
		expect(bestRegionWithinLimits([a, b], ["eu-central", "us-east"])).toEqual({
			region: "us-east",
			worstPing: 120,
		});
		expect(
			bestRegionWithinLimits(
				[{ ...a, pingLimit: 100 }, b],
				["eu-central", "us-east"]
			)
		).toEqual({ region: "eu-central", worstPing: 140 });
		expect(
			bestRegionWithinLimits(
				[
					{ ...a, pingLimit: 50 },
					{ ...b, pingLimit: 50 },
				],
				["eu-central", "us-east"]
			)
		).toBeNull();
	});

	test("any candidates: fits every member's own limit, lowest worst ping wins", () => {
		const a = { pingLimit: 100, pings: { "eu-central": 40, "us-east": 120 } };
		const b = { pingLimit: null, pings: { "eu-central": 140, "us-east": 60 } };
		const unknown = { id: "unknown", region: null };
		const fra = { id: "fra", region: "eu-central" as const };
		const servers = [
			unknown,
			fra,
			{ id: "nyc", region: "us-east" as const },
			{ id: "fra-2", region: "eu-central" as const },
		];
		const pick = (members: Parameters<typeof bestWithinLimits>[0]) =>
			bestWithinLimits(members, servers, (server) => server.region);
		// New York is over the first merc's 100; the first Frankfurt wins the tie.
		expect(pick([a, b])).toEqual({ candidate: fra, worstPing: 140 });
		// With the limit off (150) New York has the lower worst ping.
		expect(pick([{ ...a, pingLimit: null }, b])?.candidate.id).toBe("nyc");
		// No measured server fits: one that does not say where still does.
		expect(pick([{ ...a, pingLimit: 25 }, b])).toEqual({
			candidate: unknown,
			worstPing: null,
		});
		expect(
			bestWithinLimits(
				[{ ...a, pingLimit: 25 }],
				servers.slice(1),
				(server) => server.region
			)
		).toBeNull();
		// Nobody measured anything: the first candidate, as before pings.
		expect(pick([{}])?.candidate.id).toBe("unknown");
		expect(bestWithinLimits([a], [], () => null)).toBeNull();
	});

	test("the block names whom to ask", () => {
		const you = {
			displayName: "Example Scout",
			pingLimit: 80,
			pings: {
				"ap-southeast": 250,
				"eu-central": 30,
				"us-east": 110,
				"us-west": 190,
			},
			you: true,
		};
		const heavy = {
			displayName: "Example Heavy",
			pingLimit: 350,
			pings: {
				"ap-southeast": 100,
				"eu-central": 380,
				"us-east": 260,
				"us-west": 200,
			},
		};
		const calm = {
			displayName: "Example Medic",
			pingLimit: null,
			pings: { "eu-central": 60 },
		};
		const block = pingLimitBlock([heavy, you, calm]);
		expect(block?.blockers).toEqual([heavy, you]);
		expect(block?.reason).toBe(
			"No region is inside everyone's ping limit: Example Heavy 350, you 80"
		);
		// A limit that lets one region through ends the block.
		expect(
			pingLimitBlock([
				{ ...heavy, pingLimit: 350 },
				{ ...you, pingLimit: 120 },
			])
		).toBeNull();
		// No data at all: nothing blocks.
		expect(
			pingLimitBlock([{ displayName: "Example Spy", pingLimit: 25 }])
		).toBeNull();
	});
});

describe("ping sources", () => {
	test("a provider probe, then the server's own, then the metro", () => {
		expect(
			probeUrlFor({
				location: "nbg1",
				pingUrl: "https://host.example.test/ping",
				probeUrl: "https://probe.example.test/nbg1",
			})
		).toEqual({
			about: false,
			kind: "provider",
			url: "https://probe.example.test/nbg1",
		});
		expect(
			probeUrlFor({
				location: "nbg1",
				pingUrl: "https://host.example.test/ping",
			})
		).toEqual({
			about: false,
			kind: "server",
			url: "https://host.example.test/ping",
		});
		expect(probeUrlFor({ location: "nbg1" })).toEqual({
			about: true,
			kind: "metro",
			url: "https://dynamodb.eu-central-1.amazonaws.com/ping",
		});
		expect(
			probeUrlFor({
				location: "nbg1",
				pingUrl: "http://host.example.test/ping",
			})?.kind
		).toBe("metro");
		expect(
			probeUrlFor({ pingUrl: "https://host.example.test/p?x=1" })
		).toBeNull();
		expect(probeUrlFor({})).toBeNull();
	});
});
