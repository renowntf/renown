import { beforeAll, describe, expect, test } from "bun:test";

import type { RenownNotification } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { NotificationsStatus } from "../use-notifications";
import type { NotificationList as NotificationListType } from "./notification-list";
import { EMPTY_LEDGER } from "./notification-view";

// Example data only: a made-up invite on a fixed day.
const SENT = Date.parse("2026-11-30T12:00:00.000Z");
const MINUTE = 60_000;

let NotificationList: typeof NotificationListType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ NotificationList } = await import("./notification-list"));
});

const invite: RenownNotification = {
	actions: [],
	body: "Example Saxton invited you to their party.",
	createdAt: new Date(SENT).toISOString(),
	data: { partyId: "p1" },
	expiresAt: new Date(SENT + 10 * MINUTE).toISOString(),
	icon: null,
	id: "n1",
	kind: "party_invite",
	link: "/play",
	readAt: null,
	title: "Party invite",
};

function list(
	status: NotificationsStatus,
	items: readonly RenownNotification[] = [],
	now = SENT
): string {
	return renderToStaticMarkup(
		<NotificationList
			items={items}
			onDismiss={() => undefined}
			onRetry={() => undefined}
			run={() => undefined}
			view={{ ledger: EMPTY_LEDGER, now, status }}
		/>
	);
}

describe("the bell's list", () => {
	test("says there is nothing only once the answer is in", () => {
		expect(list("ready")).toContain("Nothing here");
		for (const status of ["loading", "error"] as const) {
			expect(list(status)).not.toContain("Nothing here");
		}
		expect(list("loading")).toContain("Loading your notifications");
	});

	test("a failed read says so and can be tried again", () => {
		const html = list("error");
		expect(html).toContain("Could not load your notifications");
		expect(html).toContain("Try again");
		expect(list("ready")).not.toContain("Try again");
	});

	test("notices the site has already stay with a failed read", () => {
		const html = list("error", [invite]);
		expect(html).toContain("Party invite");
		expect(html).toContain("Try again");
	});

	test("ages and buttons follow the store's clock", () => {
		const fresh = list("ready", [invite]);
		expect(fresh).toContain("just now");
		expect(fresh).toContain("Accept");
		const later = list("ready", [invite], SENT + 11 * MINUTE);
		expect(later).toContain("11 min ago");
		expect(later).not.toContain("Accept");
	});
});
