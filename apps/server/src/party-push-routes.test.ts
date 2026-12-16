import { describe, expect, setSystemTime, test } from "bun:test";
import { QUEUE_EVENT } from "@renown/game-data";

import { eventBus } from "./events";
import {
	database,
	heartbeat,
	leader,
	partyUp,
	post,
	second,
	signIn,
	status,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

// A party, invite or match change reaches the others at once (queue-push.ts),
// not on their next poll. Example data only.

usePartyRoutes();

const NAMES = new Map(
	Object.entries({ leader, second, third }).map(([name, merc]) => [
		`queue:${merc.steamId}`,
		name,
	])
);

/** Who was told to ask again while `run` ran, each once. */
async function told(run: () => Promise<unknown>): Promise<string[]> {
	const names = new Set<string>();
	const subscription = eventBus().subscribe([...NAMES.keys()], (event) => {
		if (event.type === QUEUE_EVENT) {
			names.add(NAMES.get(event.topic) ?? event.topic);
		}
	});
	await run();
	subscription.unsubscribe();
	return [...names].sort();
}

describe("Party and queue pushes", () => {
	test("who joins, picks a class, readies up or leaves: the others are told", async () => {
		signIn(leader);
		const code = (await post("/create")).data.party?.code;
		signIn(second);
		expect(await told(() => post("/join", { code }))).toEqual(["leader"]);
		signIn(third);
		expect(await told(() => post("/join", { code }))).toEqual([
			"leader",
			"second",
		]);
		expect(await told(() => post("/class", { playerClass: "medic" }))).toEqual([
			"leader",
			"second",
		]);
		expect(await told(() => post("/ready", { ready: true }))).toEqual([
			"leader",
			"second",
		]);
		expect(await told(() => post("/leave"))).toEqual(["leader", "second"]);
	});

	test("an invite and taking it back reach the invited merc", async () => {
		signIn(leader);
		await post("/create");
		const target = { steamId: second.steamId };
		expect(await told(() => post("/invite", target))).toEqual(["second"]);
		expect(await told(() => post("/kick", target))).toEqual(["second"]);
	});

	test("a removed member is told", async () => {
		await partyUp(second, third);
		expect(
			await told(() => post("/kick", { steamId: third.steamId }))
		).toEqual(["second", "third"]);
	});

	test("the party hears when its leader queues and stops", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 5 })]);
		await partyUp(second);
		expect(await told(() => post("/queue"))).toEqual(["second"]);
		expect(await told(() => post("/queue/leave"))).toEqual(["second"]);
	});

	test("a match that is found reaches every member", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp(second);
		expect(await told(() => post("/queue"))).toEqual(["leader", "second"]);
	});

	test("a read tells nobody, also when it keeps the merc as here", async () => {
		await partyUp(second);
		signIn(second);
		expect(await told(status)).toEqual([]);
		// Long enough that the read writes that the merc is still here.
		setSystemTime(new Date(Date.now() + 30_000));
		expect(await told(status)).toEqual([]);
	});
});
