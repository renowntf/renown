import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { surgesForDay } from "@renown/game-data";

import {
	type Claim,
	DAY_START,
	database,
	MINUTE,
	setClock,
	sync,
	useSurgeRoutes,
} from "./surges-routes-harness";
import { failingUpdatesWhile } from "./test-helpers/collection-faults";

// After the harness: it sets the environment this module reads as it loads.
const { SURGE_CLAIMS } = await import("./surge-claims");

// Surge XP when the API cannot finish it (#785). Example data only.

useSurgeRoutes();

const rush = surgesForDay(new Date(DAY_START)).find(
	(surge) => surge.kind === "double_xp"
)!;
const START_UNIX = Math.floor(Date.parse(rush.startsAt) / 1000);
const GRANTS = "renown_xp_grants";

/** The plugin's running total of one session in the Rush. */
function claim(xp: number, first = 10): Claim {
	return {
		firstAt: START_UNIX + first,
		id: rush.id,
		kind: rush.kind,
		lastAt: START_UNIX + 200,
		xp,
	};
}

const amounts = () => database.documents(GRANTS).map((grant) => grant.xp);

describe("surge XP that could not be settled", () => {
	const plain = database.collection;
	const collections = spyOn(database, "collection");
	let broken = { isDown: () => false, name: "" };
	beforeEach(() => {
		broken = { isDown: () => false, name: "" };
		collections.mockImplementation((name) =>
			name === broken.name
				? failingUpdatesWhile(plain(name), () => broken.isDown())
				: plain(name)
		);
		setClock(Date.parse(rush.endsAt) + MINUTE);
	});
	afterEach(() => {
		collections.mockImplementation(plain);
	});
	afterAll(() => {
		collections.mockRestore();
	});

	test("asks for the total again, and pays it once", async () => {
		broken = { isDown: () => true, name: SURGE_CLAIMS };
		const failed = await sync([claim(240)]);
		// The plugin keeps its total: nothing says that it was saved.
		expect(failed).toMatchObject({ retry: true, surges: null });
		expect(amounts()).toEqual([]);
		broken = { isDown: () => false, name: "" };
		const again = await sync([claim(240)]);
		expect(again).toMatchObject({
			surges: { paid: [{ id: rush.id, xp: 240 }] },
		});
		expect(again.birthday.grants).toEqual([
			{ label: "Double XP Rush", xp: 240 },
		]);
		expect((await sync([claim(240)])).surges?.paid).toEqual([]);
		expect(amounts()).toEqual([240]);
	});

	test("a payout cut short is finished by the merc's next sync anywhere", async () => {
		// The total is noted and the first grant written; the second is not.
		broken = { isDown: () => amounts().length === 1, name: GRANTS };
		expect((await sync([claim(1500)])).surges).toBeNull();
		expect(amounts()).toEqual([1000]);
		broken = { isDown: () => false, name: "" };
		// No total in this sync, and another game server.
		await sync(undefined, { serverId: "expeditions-01" });
		expect(amounts()).toEqual([1000, 500]);
		expect(database.documents(SURGE_CLAIMS)).toMatchObject([
			{ accepted: 1500, owing: null },
		]);
		// The total again, and then a bigger one: only the rest is paid.
		await sync([claim(1500)]);
		await sync([claim(1600)]);
		expect(amounts()).toEqual([1000, 500, 100]);
	});
});
