import { describe, expect, setSystemTime, test } from "bun:test";
import { type PlaylistEntry } from "@renown/game-data";

import {
	leader,
	mercs,
	partyUp,
	post,
	readyUp,
	request,
	second,
	signIn,
	status,
	third,
	usePartyRoutes,
} from "./party-routes-harness";

usePartyRoutes();

// On this day Missions runs as Big Squad (up to 10) and Invasion does not
// (up to 6).
const BIG_SQUAD_DAY = new Date("2026-11-28T12:00:00.000Z");

async function entriesOf(playlistId: string): Promise<PlaylistEntry[]> {
	const response = await request("/api/renown/playlists");
	const body = (await response.json()) as {
		playlists: {
			current: { entries: PlaylistEntry[] };
			playlist: { id: string };
		}[];
	};
	const entries =
		body.playlists.find((state) => state.playlist.id === playlistId)?.current
			.entries ?? [];
	expect(entries.length).toBeGreaterThan(0);
	return entries;
}

/** A party of the leader and `count - 1` mercs who joined with the code. */
async function partyOf(count: number): Promise<string> {
	const code = await partyUp();
	for (const merc of mercs.slice(3, 3 + count - 1)) {
		signIn(merc);
		expect((await post("/join", { code })).response.status).toBe(200);
	}
	signIn(leader);
	expect((await status()).party?.members).toHaveLength(count);
	return code;
}

describe("The party's size follows its missions", () => {
	test("the party says how many mercs its queue takes", async () => {
		setSystemTime(BIG_SQUAD_DAY);
		const [small] = (await entriesOf("invasion")) as [PlaylistEntry];
		const [big, other] = (await entriesOf("missions")) as [
			PlaylistEntry,
			PlaylistEntry,
		];
		signIn(leader);
		await post("/create");
		expect((await status()).capacity).toEqual({
			scope: "any",
			seats: 32,
			title: null,
		});

		await post("/selection", { entryIds: [small.id], pick: "chosen" });
		expect((await status()).capacity).toEqual({
			scope: "mission",
			seats: 6,
			title: small.title,
		});

		await post("/selection", { entryIds: [big.id], pick: "chosen" });
		expect((await status()).capacity).toEqual({
			scope: "mission",
			seats: 10,
			title: big.title,
		});

		await post("/selection", {
			entryIds: [small.id, big.id, other.id],
			pick: "chosen",
		});
		expect((await status()).capacity).toEqual({
			scope: "picks",
			seats: 10,
			title: null,
		});
	});

	test("a 6-merc mission lets in 6 mercs, by code or invite", async () => {
		setSystemTime(BIG_SQUAD_DAY);
		const [small] = (await entriesOf("invasion")) as [PlaylistEntry];
		const code = await partyOf(5);
		expect(
			(await post("/selection", { entryIds: [small.id], pick: "chosen" }))
				.response.status
		).toBe(200);

		// The sixth merc still gets in with the code.
		signIn(second);
		expect((await post("/join", { code })).data.party?.members).toHaveLength(6);

		signIn(third);
		const full = await post("/join", { code });
		expect(full.response.status).toBe(409);
		expect(full.error).toBe(
			`That party is full: ${small.title} takes up to 6 mercs.`
		);

		signIn(leader);
		const invite = await post("/invite", { steamId: third.steamId });
		expect(invite.response.status).toBe(409);
		expect(invite.error).toBe(
			`The party is full: ${small.title} takes up to 6 mercs.`
		);
		expect((await status()).party?.members).toHaveLength(6);
	});

	test("a mission too small for the party is refused, and nobody is dropped", async () => {
		setSystemTime(BIG_SQUAD_DAY);
		const [small] = (await entriesOf("invasion")) as [PlaylistEntry];
		const [big] = (await entriesOf("missions")) as [PlaylistEntry];
		await partyOf(7);
		await post("/selection", { entryIds: [big.id], pick: "chosen" });

		const picked = await post("/selection", {
			entryIds: [small.id],
			pick: "chosen",
		});
		expect(picked.response.status).toBe(409);
		expect(picked.error).toBe(
			`${small.title}: up to 6 mercs; your party has 7. Untick it or pick a bigger mission.`
		);
		const after = await status();
		expect(after.party?.members).toHaveLength(7);
		expect(after.party?.selection.entryIds).toEqual([big.id]);
		expect(after.capacity).toMatchObject({ scope: "mission", seats: 10 });
	});

	test("the queue refuses a pick the party outgrew", async () => {
		setSystemTime(BIG_SQUAD_DAY);
		const [small] = (await entriesOf("invasion")) as [PlaylistEntry];
		const [big] = (await entriesOf("missions")) as [PlaylistEntry];
		const code = await partyOf(5);
		// With a big pick too the party can grow past the small one.
		expect(
			(
				await post("/selection", {
					entryIds: [small.id, big.id],
					pick: "chosen",
				})
			).response.status
		).toBe(200);
		for (const merc of [second, third]) {
			signIn(merc);
			expect((await post("/join", { code })).response.status).toBe(200);
		}
		await readyUp(...mercs.filter((merc) => merc !== leader).slice(0, 6));
		signIn(leader);

		const queued = await post("/queue");
		expect(queued.response.status).toBe(409);
		expect(queued.error).toBe(
			`${small.title}: up to 6 mercs; your party has 7. Untick it or pick a bigger mission.`
		);
		expect((await status()).queue).toBeNull();
		expect((await status()).party?.members).toHaveLength(7);

		// Saving that same pick again is refused as well.
		const same = await post("/selection", {
			entryIds: [small.id, big.id],
			pick: "chosen",
		});
		expect(same.response.status).toBe(409);
		expect(same.error).toBe(queued.error);
	});
});
