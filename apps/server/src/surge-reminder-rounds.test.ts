import { expect, test } from "bun:test";
import { surgesForDay } from "@renown/game-data";
import type { Db } from "mongodb";

import {
	DAY_START,
	database,
	MINUTE,
	merc,
	setClock,
	useSurgeRoutes,
} from "./surges-routes-harness";

useSurgeRoutes();

const { remindOfSurges } = await import("./surge-notices");

const storm = surgesForDay(new Date(DAY_START)).find(
	(surge) => surge.kind === "overcharge"
)!;
const starts = Date.parse(storm.startsAt);

/** One look of the API's own rounds, no game server asked for anything. */
function look(now: number): Promise<number> {
	setClock(now);
	return remindOfSurges(database as unknown as Db, new Date(now));
}

test("a merc hears of a surge once while no game server runs", async () => {
	database.seed("renown_surge_reminders", [
		{ _id: merc.steamId, at: new Date(DAY_START), on: true },
	]);
	await look(starts - 9 * MINUTE);
	await look(starts - 8 * MINUTE);
	const told = database
		.documents("renown_notifications")
		.filter((doc) => doc.kind === "surge_starting");
	expect(told.map((doc) => doc.steamId)).toEqual([merc.steamId]);
});
