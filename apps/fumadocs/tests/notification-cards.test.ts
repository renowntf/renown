/// <reference types="bun" />
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notificationKindInfo } from "@renown/game-data";

// The cards a merc gets around a party and the queue.
const KINDS = [
	"party_invite",
	"party_joined",
	"party_removed",
	"queue_left",
	"queue_ready",
] as const;

test("the Notifications page lists every party and queue card", () => {
	const page = readFileSync(
		join(import.meta.dir, "../content/docs/notifications.mdx"),
		"utf8"
	);
	for (const kind of KINDS) {
		const { heading } = notificationKindInfo(kind);
		expect(page).toContain(`\n| ${heading} | Party |`);
	}
});
