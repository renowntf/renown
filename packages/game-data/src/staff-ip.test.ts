import { describe, expect, test } from "bun:test";

import { readStacReason, staffIp } from "./staff-ip";

describe("Staff: IP addresses", () => {
	test("takes a player's IPv4 address", () => {
		expect(staffIp(" 203.0.113.9 ")).toBe("203.0.113.9");
		expect(staffIp("10.0.0.4")).toBe("10.0.0.4");
	});

	test("refuses what no single player has", () => {
		for (const value of [
			"",
			"127.0.0.1",
			"0.0.0.0",
			"169.254.12.9",
			"224.0.0.1",
			"255.255.255.255",
			"203.0.113.256",
			"203.0.113.09",
			"203.0.113",
			"203.0.113.9:27005",
			"2001:db8::1",
			"203.0.113.9; quit",
		]) {
			expect(`${value} ${staffIp(value)}`).toBe(`${value} null`);
		}
	});
});

describe("Staff: StAC's ban reasons", () => {
	test("reads what it saw and the demo", () => {
		expect(
			readStacReason(
				"[StAC] Banned for 5 fake angle detections. Demo file: auto-20261217-mvm_decoy.dem"
			)
		).toEqual({
			demo: "auto-20261217-mvm_decoy.dem",
			detection: "5 fake angle detections",
		});
	});

	test("reads a ban with no demo, and one with nothing said", () => {
		expect(readStacReason("[StAC] Banned for known cheat cvars")).toEqual({
			demo: null,
			detection: "known cheat cvars",
		});
		expect(readStacReason("[StAC]")).toEqual({ demo: null, detection: null });
	});
});
