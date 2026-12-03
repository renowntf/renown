import { describe, expect, test } from "bun:test";
import {
	isServerLocationId,
	locationProbeUrl,
	pingGrade,
	SERVER_LOCATIONS,
	SERVER_REGIONS,
} from "@renown/game-data";

import { parseRejoin } from "@/components/party-parse";
import { parseLiveMatch } from "@/components/use-live-match";

describe("regions", () => {
	test("every region pings a data centre inside it", () => {
		for (const region of SERVER_REGIONS) {
			expect(SERVER_LOCATIONS[region.probe].regionId).toBe(region.id);
		}
	});

	test("probes go to a health page in the same metro, over HTTPS", () => {
		expect(locationProbeUrl("sin")).toBe(
			"https://dynamodb.ap-southeast-1.amazonaws.com/ping"
		);
		expect(locationProbeUrl("ash")).toBe(
			"https://dynamodb.us-east-1.amazonaws.com/ping"
		);
	});

	test("only known location ids pass", () => {
		expect(isServerLocationId("nbg1")).toBe(true);
		expect(isServerLocationId("chicago")).toBe(false);
		expect(isServerLocationId(null)).toBe(false);
	});

	test("grades follow the bar cut-offs", () => {
		expect(pingGrade(18)).toBe("great");
		expect(pingGrade(60)).toBe("great");
		expect(pingGrade(61)).toBe("good");
		expect(pingGrade(140)).toBe("playable");
		expect(pingGrade(171)).toBe("rough");
	});
});

describe("parsers keep where the server runs", () => {
	const rejoin = {
		connectAddress: "203.0.113.10:27015",
		expiresAt: new Date(Date.now() + 60_000).toISOString(),
		playlistId: "missions",
		serverId: "example",
	};

	test("rejoin keeps a known location and drops anything else", () => {
		expect(parseRejoin({ ...rejoin, location: "sin" })?.location).toBe("sin");
		expect(parseRejoin({ ...rejoin, location: "mars" })?.location).toBeNull();
		expect(parseRejoin(rejoin)?.location).toBeNull();
	});

	const now = new Date().toISOString();
	const live = (
		extra: Record<string, unknown>,
		player: Record<string, unknown>
	) =>
		parseLiveMatch({
			match: {
				mapId: "mvm_decoy",
				players: [{ displayName: "Example Scout", ...player }],
				startedAt: now,
				updatedAt: now,
				...extra,
			},
		});

	test("live match keeps location and each merc's ping", () => {
		const match = live({ location: "ash" }, { ping: 41.6 });
		expect(match?.location).toBe("ash");
		expect(match?.players[0]?.ping).toBe(42);
	});

	test("a broken ping report shows as no ping", () => {
		expect(live({}, { ping: -3 })?.players[0]?.ping).toBeNull();
		expect(live({}, { ping: 5000 })?.players[0]?.ping).toBeNull();
		expect(live({}, { ping: "fast" })?.players[0]?.ping).toBeNull();
		expect(live({}, {})?.location).toBeNull();
	});
});
