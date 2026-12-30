import { describe, expect, test } from "bun:test";

import { JOIN_SETTLE_MS } from "./matchmaking";
import {
	arrivals,
	arrive,
	at,
	clockAt,
	NOW,
	PARTIES,
	pairMatched,
	TICKETS,
} from "./party-arrived-harness";
import {
	database,
	heartbeat,
	leader,
	mercs,
	partyUp,
	post,
	second,
	signIn,
	status,
	usePartyRoutes,
} from "./party-routes-harness";

// The party answer says when each member's game client joined the server
// the queue sent the party to (PartyMember `arrivedAt`, ISO 8601 UTC): the
// only fact the lineup's green check is drawn from. It lasts the whole
// mission, past the ticket's hold. The resets are in
// party-arrived-reset-routes.test.ts. Example data only.

usePartyRoutes();

describe("when a member's game client joined the party's server", () => {
	test("null before the arrival, then the time, for that member only", async () => {
		await pairMatched();
		const nobody = {
			[leader.steamId]: null,
			[second.steamId]: null,
		};
		expect(arrivals(await status())).toEqual(nobody);

		clockAt(3000);
		await arrive(leader.steamId);
		const seen = {
			[leader.steamId]: at(3000),
			[second.steamId]: null,
		};
		expect(arrivals(await status())).toEqual(seen);
		expect(at(3000)).toBe("2026-12-08T08:00:03.000Z");
		signIn(second);
		expect(arrivals(await status())).toEqual(seen);
	});

	test("it outlives the ticket, whose hold is let go JOIN_SETTLE_MS later", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		clockAt(JOIN_SETTLE_MS + 1000);
		const seen = {
			[leader.steamId]: at(),
			[second.steamId]: null,
		};
		expect(arrivals(await status())).toEqual(seen);
		signIn(second);
		const answer = await status();
		// The second merc still holds their slot; the leader's ticket is done.
		expect(answer.queue?.stage).toBe("ready");
		expect(arrivals(answer)).toEqual(seen);
		expect(
			database.documents(TICKETS).map((ticket) => ticket._id)
		).not.toContain(leader.steamId);
	});

	test("a repeated arrival keeps the first time", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		clockAt(5000);
		await arrive(leader.steamId);
		expect(arrivals(await status())[leader.steamId]).toBe(at());
		// The game server asks again every 2 minutes, after the hold.
		clockAt(JOIN_SETTLE_MS + 120_000);
		await arrive(leader.steamId);
		expect(arrivals(await status())[leader.steamId]).toBe(at());
	});

	test("a party of one sees its own arrival", async () => {
		clockAt(0);
		database.seed("renown_server_heartbeats", [heartbeat({ players: 2 })]);
		await partyUp();
		expect((await post("/queue")).data.queue?.stage).toBe("ready");
		await arrive(leader.steamId);
		expect(arrivals(await status())).toEqual({ [leader.steamId]: at() });
	});
});

describe("an arrival that does not count", () => {
	test("on another server than the match's", async () => {
		await pairMatched();
		await arrive(leader.steamId, "expeditions-01");
		expect(arrivals(await status())[leader.steamId]).toBeNull();
	});

	test("on a slot whose server still loads the mission", async () => {
		await pairMatched();
		await database
			.collection(TICKETS)
			.updateOne(
				{ _id: leader.steamId },
				{ $set: { "match.preparingSince": new Date(NOW) } }
			);
		await arrive(leader.steamId);
		expect(arrivals(await status())[leader.steamId]).toBeNull();
	});

	test("a merc on the server early keeps the slot, and counts once the mission is up", async () => {
		await pairMatched();
		const preparing = (since: Date | null) =>
			database
				.collection(TICKETS)
				.updateOne(
					{ _id: leader.steamId },
					{ $set: { "match.preparingSince": since } }
				);
		const match = () =>
			database.documents(TICKETS).find(({ _id }) => _id === leader.steamId)
				?.match;
		await preparing(new Date(NOW));
		const held = structuredClone(match());
		await arrive(leader.steamId);
		// Neither the end of the hold nor the arrival changed.
		expect(match()).toEqual(held);

		await preparing(null);
		clockAt(60_000);
		await arrive(leader.steamId);
		expect(arrivals(await status())[leader.steamId]).toBe(at(60_000));
	});

	test("on a hold that ran out", async () => {
		await pairMatched();
		await database
			.collection(TICKETS)
			.updateOne(
				{ _id: leader.steamId },
				{ $set: { "match.expiresAt": new Date(NOW - 1000) } }
			);
		await arrive(leader.steamId);
		signIn(second);
		expect(arrivals(await status())[leader.steamId]).toBeNull();
	});

	test("on a ticket of another party", async () => {
		await pairMatched();
		await database
			.collection(TICKETS)
			.updateOne({ _id: leader.steamId }, { $set: { partyId: "elsewhere" } });
		await arrive(leader.steamId);
		signIn(second);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: null,
			[second.steamId]: null,
		});
	});

	test("a record of another server than the reader's match is not shown", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		await database
			.collection(PARTIES)
			.updateOne({}, { $set: { "arrivals.serverId": "expeditions-01" } });
		signIn(second);
		expect(arrivals(await status())[leader.steamId]).toBeNull();
	});
});

describe("only the party sees it", () => {
	test("a member of another party never gets or gives this party's fact", async () => {
		const [, , , fourth, fifth] = mercs as [
			unknown,
			unknown,
			unknown,
			(typeof mercs)[number],
			(typeof mercs)[number],
		];
		await pairMatched();
		// A second party on the same server.
		signIn(fourth);
		const code = (await post("/create")).data.party?.code ?? "";
		signIn(fifth);
		expect((await post("/join", { code })).response.status).toBe(200);
		await post("/ready", { ready: true });
		signIn(fourth);
		expect((await post("/queue")).data.queue?.match?.serverId).toBe(
			"teufort-01"
		);

		await arrive(leader.steamId);
		signIn(fourth);
		const other = await status();
		expect(arrivals(other)).toEqual({
			[fourth.steamId]: null,
			[fifth.steamId]: null,
		});
		expect(JSON.stringify(other.party)).not.toContain(leader.steamId);

		clockAt(2000);
		await arrive(fourth.steamId);
		signIn(second);
		expect(arrivals(await status())).toEqual({
			[leader.steamId]: at(),
			[second.steamId]: null,
		});
		signIn(fifth);
		expect(arrivals(await status())).toEqual({
			[fourth.steamId]: at(2000),
			[fifth.steamId]: null,
		});
	});

	test("a failed read names nobody and the party screen still answers", async () => {
		await pairMatched();
		await arrive(leader.steamId);
		const { collection } = database;
		database.collection = (name) => {
			const real = collection(name);
			return name === PARTIES
				? {
						...real,
						findOne: (filter, options) =>
							JSON.stringify(options ?? {}).includes("arrivals")
								? Promise.reject(new Error("Example outage"))
								: real.findOne(filter, options),
					}
				: real;
		};
		try {
			expect(arrivals(await status())).toEqual({
				[leader.steamId]: null,
				[second.steamId]: null,
			});
		} finally {
			database.collection = collection;
		}
		expect(arrivals(await status())[leader.steamId]).toBe(at());
	});
});
