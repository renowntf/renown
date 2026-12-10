import { afterEach, describe, expect, test } from "bun:test";
import {
	BAR_EARNINGS,
	battlePassXpForLevel,
	COSMETIC_CATALOG,
} from "@renown/game-data";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { BAR_DEFERRED } from "./bar-deferred";
import type { BarsMigrationResult } from "./bars-migration";
import { BARS_NOT_READY, barsReady, holdBars, releaseBars } from "./bars-ready";
import {
	clock,
	database,
	merc,
	request,
	seedWallet,
	signIn,
	siteWrite,
	sync,
	useCosmeticsRoutes,
	wallet,
} from "./cosmetics-routes-harness";
import { DatabaseError } from "./errors";
import type { Database as DatabaseService } from "./services/database";

// The bar wallets held until the Australium bars migration passes
// (bars-ready.ts, bars-migration-start.ts): no buy and no credit reaches the
// wallet or the ledger meanwhile, a credit a sync sent is paid once they are
// released, and the migration is run again until it keeps the wallet
// totals. The migration itself is faked here; bars-migration.test.ts runs
// the real one on Mongo. Example data only.

useCosmeticsRoutes();

// After the harness: these load the database module, which reads the env
// the harness mocks.
const { retryBarsMigration, settleBars } = await import(
	"./bars-migration-start"
);
const { Database } = await import("./services/database");
const { creditSyncBars } = await import("./cosmetics-bars");

afterEach(releaseBars);

const onFakeDb = Database.of({
	run: (query) =>
		Effect.tryPromise({
			catch: (cause) => new DatabaseError({ cause }),
			try: () => query(database as unknown as Db),
		}),
});

function onDatabase<A, E>(effect: Effect.Effect<A, E, DatabaseService>) {
	return Effect.runPromise(
		effect.pipe(Effect.provideService(Database, onFakeDb))
	);
}

const NONE = { changed: 0, found: 0 };

/** What a migration run answers, with these wallet totals. */
function migrated(before: number, after: number): BarsMigrationResult {
	return {
		contractPayouts: NONE,
		dryRun: false,
		headBackpacks: NONE,
		headBanks: NONE,
		ledger: { ...NONE, dropped: false },
		rewardGrants: NONE,
		seasonPassClaims: NONE,
		tunables: NONE,
		tunablesHistory: NONE,
		walletTotals: { after, before },
		wallets: NONE,
	};
}

const passes = () => Promise.resolve(migrated(0, 0));

/** A sync that reports season pass level 20: two season-level credits. */
function creditSeasonLevels() {
	const levelTwenty = {
		contracts: [],
		serverId: "teufort-01",
		stats: {},
		steamId: merc.steamId,
		xp: { seasonPassLevel: 20 },
	} as unknown as Parameters<typeof creditSyncBars>[1];
	return creditSyncBars(
		database as unknown as Db,
		levelTwenty,
		new Map(),
		1,
		new Date(clock)
	);
}

function seasonLevelEntries(name: string) {
	return database
		.documents(name)
		.filter((doc) => String(doc.key).startsWith("season-level:"));
}

const forSale = COSMETIC_CATALOG.find(
	(item) => item.source.kind === "bars" && !(item.consumable || item.requires)
);

describe("while the bar wallets are held", () => {
	test("a buy answers 503 and spends nothing", async () => {
		expect(forSale).toBeDefined();
		await seedWallet(merc.steamId, [], { bars: 9000 });
		signIn(merc);
		holdBars();
		const response = await request(
			"/api/renown/cosmetics/buy",
			siteWrite("POST", { itemId: forSale?.id })
		);
		expect(response.status).toBe(503);
		expect(response.headers.get("Retry-After")).toBe("60");
		const answer = (await response.json()) as { error?: string };
		expect(answer.error).toBe(BARS_NOT_READY);
		expect(wallet()?.bars).toBe(9000);
		expect(wallet()?.owned).toEqual([]);
		expect(database.documents("renown_bar_ledger")).toHaveLength(0);
	});

	test("a sync is still taken and writes no wallet or ledger", async () => {
		holdBars();
		await sync([], battlePassXpForLevel(20));
		expect(wallet()).toBeUndefined();
		expect(database.documents("renown_bar_ledger")).toHaveLength(0);
	});

	test("a sync credit writes nothing and is never marked applied", async () => {
		holdBars();
		expect(await creditSeasonLevels()).toBe(0);
		expect(await creditSeasonLevels()).toBe(0);
		expect(wallet()).toBeUndefined();
		expect(database.documents("renown_bar_ledger")).toHaveLength(0);
		// Kept once per key however often it is sent.
		expect(seasonLevelEntries(BAR_DEFERRED)).toHaveLength(2);
	});

	test("once released, each held sync credit is paid exactly once", async () => {
		holdBars();
		await creditSeasonLevels();
		expect(await onDatabase(settleBars(passes))).toBe(true);
		expect(barsReady()).toBe(true);
		expect(database.documents(BAR_DEFERRED)).toHaveLength(0);

		const paid = BAR_EARNINGS.tenSeasonLevels * 2;
		expect(seasonLevelEntries("renown_bar_ledger")).toHaveLength(2);
		expect(wallet()?.bars).toBe(paid);
		// The same keys sent again by later syncs add nothing.
		expect(await creditSeasonLevels()).toBe(0);
		expect(await creditSeasonLevels()).toBe(0);
		expect(seasonLevelEntries("renown_bar_ledger")).toHaveLength(2);
		expect(wallet()?.bars).toBe(paid);
	});
});

describe("the bars migration at start", () => {
	test("a failed run keeps them held; a passing retry releases them", async () => {
		holdBars();
		let runs = 0;
		const failsTwice = () => {
			runs += 1;
			if (runs <= 2) {
				return Promise.reject(new Error("example outage"));
			}
			return passes();
		};
		expect(await onDatabase(settleBars(failsTwice))).toBe(false);
		expect(barsReady()).toBe(false);
		await onDatabase(
			retryBarsMigration({ firstMs: 1, maxMs: 2, migrate: failsTwice })
		);
		expect(runs).toBe(3);
		expect(barsReady()).toBe(true);
	});

	test("a run whose wallet totals differ keeps them held", async () => {
		holdBars();
		const differs = () => Promise.resolve(migrated(46, 45));
		expect(await onDatabase(settleBars(differs))).toBe(false);
		expect(barsReady()).toBe(false);
		signIn(merc);
		const response = await request(
			"/api/renown/cosmetics/buy",
			siteWrite("POST", { itemId: forSale?.id })
		);
		expect(response.status).toBe(503);
	});

	test("a server that was never held is not held again", async () => {
		let runs = 0;
		const counts = () => {
			runs += 1;
			return passes();
		};
		expect(await onDatabase(settleBars(counts))).toBe(true);
		expect(runs).toBe(0);
	});
});
