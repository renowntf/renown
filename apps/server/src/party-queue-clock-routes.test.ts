import { describe, expect, setSystemTime, test } from "bun:test";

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

// Every member of a party in the queue reads the same queue clock: the time
// the leader started it (#106). Example data only.

usePartyRoutes();

describe("The party queue clock", () => {
	test("every member reads the queue and the time it started", async () => {
		database.seed("renown_server_heartbeats", [heartbeat({ players: 5 })]);
		await partyUp(second, third);
		expect((await post("/queue")).response.status).toBe(200);
		const started = (await status()).queue;
		expect(started?.stage).toBe("searching");
		setSystemTime(new Date(Date.now() + 5000));
		for (const merc of [second, third, leader]) {
			signIn(merc);
			const queue = (await status()).queue;
			expect(queue?.stage).toBe("searching");
			expect(queue?.joinedAt).toBe(started?.joinedAt);
		}
		setSystemTime();
	});
});
