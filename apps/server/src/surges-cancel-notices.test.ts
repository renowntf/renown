import { beforeEach, describe, expect, test } from "bun:test";
import { surgesForDay } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	DAY_START,
	database,
	json,
	MINUTE,
	merc,
	request,
	serverPoll,
	setClock,
	signIn,
	useSurgeRoutes,
} from "./surges-routes-harness";
import { interruptedDb } from "./test-helpers/interrupted-db";

useSurgeRoutes();

const { noticeSurgeStarting } = await import("./surge-notices");
const { readSurgeSetup } = await import("./surge-store");

const storm = surgesForDay(new Date(DAY_START)).find(
	(surge) => surge.kind === "overcharge"
)!;
const due = Date.parse(storm.startsAt) - 9 * MINUTE;
const REMINDERS = "renown_surge_reminders";
const NOTIFICATIONS = "renown_notifications";

const told = () =>
	database
		.documents(NOTIFICATIONS)
		.filter((doc) => doc.kind === "surge_starting");
/** The reminders a merc still sees. */
const open = () =>
	told().filter((doc) => (doc.visibleUntil as Date).getTime() > Date.now());

async function cancel(): Promise<void> {
	signIn("admin");
	const answer = await json(
		`/api/renown/admin/surges/${storm.id}/cancel`,
		"POST"
	);
	expect(answer.status).toBe(200);
}

/** The reminders in the merc's bell, as the site asks for them. */
async function bell(): Promise<unknown[]> {
	signIn("merc");
	const answer = (await (
		await request("/api/renown/notifications")
	).json()) as { items: { kind: string }[] };
	return answer.items.filter((item) => item.kind === "surge_starting");
}

function seedMercs(count: number): void {
	database.seed(
		REMINDERS,
		Array.from({ length: count }, (_, index) => ({
			_id: `7656119800005${String(index).padStart(4, "0")}`,
			at: new Date(DAY_START),
			on: true,
		}))
	);
}

describe("a cancelled surge takes back its reminder", () => {
	beforeEach(() => setClock(due));

	test("the notice leaves the merc's bell, also after the switch went off", async () => {
		signIn("merc");
		await json("/api/renown/surges/remind", "POST", { on: true });
		await serverPoll();
		expect(await bell()).toHaveLength(1);
		await json("/api/renown/surges/remind", "POST", { on: false });
		setClock(due + MINUTE);
		await cancel();
		expect(await bell()).toHaveLength(0);
		expect(told().map((doc) => doc.steamId)).toEqual([merc.steamId]);
	});

	test("every merc's, past one batch", async () => {
		seedMercs(250);
		await serverPoll();
		expect(open()).toHaveLength(250);
		setClock(due + MINUTE);
		await cancel();
		expect(open()).toHaveLength(0);
	});

	test("the reminder of another event stays", async () => {
		database.seed(NOTIFICATIONS, [
			{
				_id: "example-other-event",
				createdAt: new Date(due),
				data: { surgeId: "dxp-20270303-9" },
				kind: "surge_starting",
				readAt: null,
				steamId: merc.steamId,
				visibleUntil: new Date(due + 60 * MINUTE),
			},
		]);
		database.seed(REMINDERS, [
			{ _id: merc.steamId, at: new Date(DAY_START), on: true },
		]);
		await serverPoll();
		expect(open()).toHaveLength(2);
		await cancel();
		expect(open().map((doc) => doc._id)).toEqual(["example-other-event"]);
	});

	test("one cancelled while mercs are being told tells no more of them", async () => {
		seedMercs(250);
		const now = new Date(due);
		const setup = await readSurgeSetup(database as unknown as Db, now);
		const during = interruptedDb(database, NOTIFICATIONS, 50, cancel);
		await noticeSurgeStarting(during, setup, now);
		expect(told()).toHaveLength(100);
		expect(open()).toHaveLength(0);
	});

	test("a poll that read the plan before the cancel tells nobody", async () => {
		seedMercs(3);
		const now = new Date(due);
		const setup = await readSurgeSetup(database as unknown as Db, now);
		await cancel();
		expect(
			await noticeSurgeStarting(database as unknown as Db, setup, now)
		).toBe(0);
		expect(told()).toHaveLength(0);
	});
});
