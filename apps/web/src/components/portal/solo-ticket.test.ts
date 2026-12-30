import { describe, expect, test } from "bun:test";
import type { QueueTicket } from "@renown/game-data";

import { soloTicket } from "./solo-ticket";

// Which ticket opens TF2 without a click. Example data only.

const ticket = {
	joinedAt: "2026-12-17T00:00:00.000Z",
	stage: "ready",
} as QueueTicket;

describe("TF2 opens by itself", () => {
	test("not for a party's match, also after a reload", () => {
		expect(soloTicket("loading", ticket)).toBeNull();
		expect(soloTicket("ready", ticket)).toBeNull();
	});

	test("for a ticket where parties cannot be used", () => {
		expect(soloTicket("unavailable", ticket)).toBe(ticket);
		expect(soloTicket("unavailable", null)).toBeNull();
	});
});
