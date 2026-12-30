import { describe, expect, test } from "bun:test";
import {
	battlePassXpForLevel,
	DEFAULT_ADMIN_CONFIG,
	DUTY_MAX_REROLLS,
	isCosmeticSlot,
	SANTA_HAT,
} from "@renown/game-data";
import { Effect } from "effect";
import {
	claim,
	clock,
	DECEMBER,
	database,
	JANUARY,
	merc,
	mountSeasonPassRoutes,
	pass,
	request,
	rewardAt,
	setClock,
	setSession,
	sitePass,
	sync,
	wallet,
} from "./season-pass-routes-harness";
import { TEST_ORIGIN } from "./test-helpers/route-app";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";

// Claiming season pass rewards, Vintage quality after the season, the pass
// news a sync carries into the game, and the index that keeps a claim single.

mountSeasonPassRoutes();

// Loaded after the harness has mocked the database and the env.
const { ensureSeasonPassIndexes, SEASON_PASS_CLAIM_INDEX, SEASON_PASS_CLAIMS } =
	await import("./season-pass-store");
const { Database } = await import("./services/database");

describe("Claiming", () => {
	test("each reward is claimed and paid once", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		// The sync's play pays its own bars (cleared waves, season levels).
		const before = wallet()?.bars ?? 0;
		const bars = rewardAt(clock, 1, "bars");
		const first = await claim(bars.id);
		expect(first.status).toBe(200);
		expect(first.data.claimed).toContain(bars.id);
		expect(wallet()?.bars).toBe(before + 1);
		const again = await claim(bars.id);
		expect(again.status).toBe(200);
		expect(again.data.claimed.filter((id) => id === bars.id)).toHaveLength(1);
		expect(wallet()?.bars).toBe(before + 1);
		expect(
			database
				.documents("renown_season_pass_claims")
				.filter((doc) => doc.rewardId === bars.id)
		).toHaveLength(1);
	});

	test("a title lands in the Locker and a Contract Reroll in the pocket", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const title = rewardAt(clock, 3, "title");
		expect((await claim(title.id)).status).toBe(200);
		expect(wallet()?.owned).toContain(title.cosmeticId ?? "");
		const grants = database
			.documents("renown_reward_grants")
			.filter((grant) => grant.source === "season-pass");
		expect(grants).toHaveLength(1);
		expect(grants[0]).toMatchObject({
			itemId: title.cosmeticId,
			kind: "title",
			season: "season-3",
			steamId: merc.steamId,
		});

		const reroll = rewardAt(clock, 15, "contractReroll");
		await claim(reroll.id);
		await claim(reroll.id);
		const duty = database
			.documents("renown_daily_duty")
			.find((doc) => doc._id === merc.steamId);
		expect(duty?.rerolls).toBe(1);
		expect(DUTY_MAX_REROLLS).toBeGreaterThan(1);
	});

	test("a claim that was never paid can be claimed again, and pays once", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		// The database went away between the claim and its payout.
		const reroll = rewardAt(clock, 15, "contractReroll");
		await claim(reroll.id);
		const id = `${merc.steamId}:${reroll.id}`;
		database.clear("renown_daily_duty");
		await database
			.collection(SEASON_PASS_CLAIMS)
			.updateOne({ _id: id }, { $set: { paidAt: null } });
		expect((await pass()).claimed).not.toContain(reroll.id);

		const again = await claim(reroll.id);
		expect(again.status).toBe(200);
		expect(again.data.claimed).toContain(reroll.id);
		await claim(reroll.id);
		const duty = database
			.documents("renown_daily_duty")
			.find((doc) => doc._id === merc.steamId);
		expect(duty?.rerolls).toBe(1);
	});

	test("a reward above the merc's level is refused", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const later = rewardAt(clock, 23, "title");
		const refused = await claim(later.id);
		expect(refused.status).toBe(409);
		expect(refused.data.error).toBe("Reach level 23 first");
		expect((await claim(rewardAt(clock, 18, "bars").id)).status).toBe(409);
		expect((await pass()).claimed).toEqual([]);
		expect(database.documents("renown_season_pass_claims")).toHaveLength(0);
	});

	test("unknown rewards, other seasons and the premium column are refused", async () => {
		await sync(48_750, 3);
		setSession({ user: merc });
		expect((await claim("no-such-reward")).status).toBe(400);
		expect((await claim(42)).status).toBe(400);
		expect((await claim("season-2-free-1-metal-1")).status).toBe(400);
		const premium = sitePass(clock).rewards.find(
			(reward) => reward.track === "premium"
		);
		expect(premium).toBeDefined();
		expect((await claim(premium?.id)).status).toBe(403);
		expect((await pass()).premiumColumn).toBe("hidden");
	});
});

const ANY_PLUS = /plus/i;

describe("The premium column switch (Renown Plus)", () => {
	/** Admin saves the season with its premiumColumn switch. */
	async function saveSeason(premiumColumn?: "on" | "preview") {
		database.clear("renown_game_config");
		await database.collection("renown_game_config").insertOne({
			...DEFAULT_ADMIN_CONFIG,
			_id: "current",
			season: { ...MONTHLY_FROM_AUGUST, premiumColumn },
		});
	}

	test("a saved preview (the old greyed column) reads as hidden", async () => {
		await saveSeason("preview");
		await sync(48_750, 3);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer.premiumColumn).toBe("hidden");
		expect(JSON.stringify(answer)).not.toMatch(ANY_PLUS);
		database.clear("renown_game_config");
	});

	test("off by default: the answer says hidden and says no more of Plus", async () => {
		await sync(48_750, 3);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer.premiumColumn).toBe("hidden");
		expect(answer.premium).toBe(false);
		expect(JSON.stringify(answer)).not.toMatch(ANY_PLUS);
		const premium = sitePass(clock).rewards.filter(
			(reward) => reward.track === "premium"
		);
		expect(premium.length).toBeGreaterThan(0);
		const answers = await Promise.all(
			premium.slice(0, 3).map((reward) => claim(reward.id))
		);
		expect(answers.map((refusal) => refusal.status)).toEqual([403, 403, 403]);
		expect(database.documents("renown_season_pass_claims")).toHaveLength(0);
	});

	test("off: the public snapshot carries no premium item of the track", async () => {
		const response = await request("/api/renown/bootstrap");
		expect(response.status).toBe(200);
		const { snapshot } = (await response.json()) as {
			snapshot: { seasonPassRewards: Record<string, unknown>[] };
		};
		expect(snapshot.seasonPassRewards.length).toBeGreaterThan(0);
		expect(
			snapshot.seasonPassRewards.filter((reward) => "premium" in reward)
		).toEqual([]);
	});

	test("the Locker catalog lists the premium column's items only with it shown", async () => {
		async function catalogIds() {
			const response = await request("/api/renown/cosmetics");
			expect(response.status).toBe(200);
			const { items } = (await response.json()) as { items: { id: string }[] };
			return items.map((item) => item.id);
		}
		database.clear("renown_game_config");
		const hidden = await catalogIds();
		expect(hidden).toContain("banner-foundry-route");
		expect(hidden).not.toContain("banner-invasion-route");
		await saveSeason("on");
		expect(await catalogIds()).toContain("banner-invasion-route");
		database.clear("renown_game_config");
	});

	test("on: the answer carries the season's setting, claims stay refused", async () => {
		await saveSeason("on");
		await sync(48_750, 3);
		setSession({ user: merc });
		expect((await pass()).premiumColumn).toBe("on");
		const premium = sitePass(clock).rewards.find(
			(reward) => reward.track === "premium"
		);
		const refused = await claim(premium?.id);
		expect(refused.status).toBe(403);
		expect(database.documents("renown_season_pass_claims")).toHaveLength(0);
	});
});

// renown#340: the Locker dropped most claimed rewards, because the catalog did
// not have them. Example data only.
describe("The Locker", () => {
	interface Locker {
		equipped: Record<string, string>;
		owned: string[];
	}

	async function locker(): Promise<Locker> {
		const response = await request("/api/renown/cosmetics/me");
		expect(response.status).toBe(200);
		return (await response.json()) as Locker;
	}

	async function wear(kind: string, itemId: string): Promise<Locker> {
		const response = await request("/api/renown/cosmetics/equip", {
			body: JSON.stringify({ itemId, kind }),
			headers: { "content-type": "application/json", origin: TEST_ORIGIN },
			method: "PUT",
		});
		expect(response.status).toBe(200);
		return (await response.json()) as Locker;
	}

	/** A claim as it was paid before the catalog had the pass's items. */
	async function claimedBefore(kind: string, itemId: string) {
		const reward = sitePass(clock).rewards.find(
			(entry) => entry.track === "free" && entry.kind === kind
		);
		if (!reward) {
			throw new Error(`No free ${kind}`);
		}
		const { steamId } = merc;
		const paid = { at: new Date(clock), kind, label: reward.label, steamId };
		await database.collection("renown_reward_grants").insertOne({
			...paid,
			_id: `${steamId}:season-pass:${reward.id}`,
			amount: 0,
			bars: 0,
			itemId,
			quality: reward.quality,
			season: reward.season,
			source: "season-pass",
		});
		await database.collection(SEASON_PASS_CLAIMS).insertOne({
			...paid,
			_id: `${steamId}:${reward.id}`,
			amount: 0,
			claimedAt: new Date(clock),
			cosmeticId: itemId,
			level: reward.level,
			paidAt: new Date(clock),
			quality: reward.quality,
			rewardId: reward.id,
			season: reward.season,
			seasonId: sitePass(clock).seasonId,
		});
		return reward;
	}

	test("every free reward with a slot shows once it is claimed", async () => {
		setClock(DECEMBER);
		await sync(battlePassXpForLevel(sitePass(clock).levels), 4);
		setSession({ user: merc });
		const rewards = sitePass(clock).rewards.filter(
			(reward) => reward.track === "free" && isCosmeticSlot(reward.kind)
		);
		expect(rewards.length).toBeGreaterThan(10);
		for (const reward of rewards) {
			// biome-ignore lint/performance/noAwaitInLoops: one merc, one claim at a time.
			expect((await claim(reward.id)).status).toBe(200);
		}
		const { owned } = await locker();
		expect(
			rewards.filter((reward) => !owned.includes(reward.cosmeticId ?? ""))
		).toEqual([]);
	});

	test("rewards claimed before the fix show and can be worn", async () => {
		setClock(DECEMBER);
		setSession({ user: merc });
		const banner = "pass-smissmas-banner-sleigh-tracks";
		await claimedBefore("banner", banner);
		// Paid under the pass's own id; the catalog has it as Smissmas Snow.
		const snow = await claimedBefore(
			"profileEffect",
			"pass-smissmas-effect-smissmas-snow"
		);
		const { owned } = await locker();
		expect(owned).toContain(banner);
		expect(owned).toContain(snow.cosmeticId ?? "");
		await wear("banner", banner);
		const worn = await wear("profileEffect", snow.cosmeticId ?? "");
		expect(worn.equipped).toMatchObject({
			banner,
			profileEffect: snow.cosmeticId,
		});
	});

	test("a reward claimed before the fix is not paid again", async () => {
		setClock(DECEMBER);
		await sync(battlePassXpForLevel(sitePass(clock).levels), 4);
		setSession({ user: merc });
		const snow = await claimedBefore(
			"profileEffect",
			"pass-smissmas-effect-smissmas-snow"
		);
		await locker();
		const before = wallet();
		const again = await claim(snow.id);
		expect(again.status).toBe(200);
		expect(wallet()?.bars).toBe(before?.bars ?? 0);
		expect(wallet()?.owned).toEqual(before?.owned ?? []);
		for (const name of ["renown_reward_grants", SEASON_PASS_CLAIMS]) {
			expect(
				database
					.documents(name)
					.filter((doc) => String(doc._id).endsWith(snow.id))
			).toHaveLength(1);
		}
	});

	test("an old reward shows however many grants came after it", async () => {
		setClock(DECEMBER);
		setSession({ user: merc });
		const banner = "pass-smissmas-banner-sleigh-tracks";
		database.seed(
			"renown_reward_grants",
			Array.from({ length: 250 }, (_, index) => ({
				_id: `${merc.steamId}:example-${index}`,
				at: new Date(clock),
				bars: 0,
				itemId: `example-${index}`,
				kind: "example",
				steamId: merc.steamId,
			}))
		);
		await claimedBefore("banner", banner);
		expect((await locker()).owned).toContain(banner);
	});
});

describe("Vintage", () => {
	test("Smissmas items are Genuine in December and Vintage after it", async () => {
		setClock(DECEMBER);
		await sync(battlePassXpForLevel(SANTA_HAT.passLevel), 4);
		setSession({ user: merc });
		const hat = sitePass(clock).rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		expect(hat?.level).toBe(SANTA_HAT.passLevel);
		expect((await claim(hat?.id)).status).toBe(200);
		expect(wallet()?.owned).toContain(SANTA_HAT.id);
		expect((await pass()).items).toEqual([
			{
				cosmeticId: SANTA_HAT.id,
				kind: "hat",
				label: SANTA_HAT.label,
				quality: "genuine",
				rewardId: hat?.id ?? "",
				season: "season-4",
			},
		]);

		setClock(JANUARY);
		const january = await pass();
		expect(january.seasonId).toBe("season-5");
		expect(january.items.map((item) => item.quality)).toEqual(["vintage"]);
		// A new season, a new pass: nothing of it claimed yet.
		expect(january.claimed).toEqual([]);
	});
});

describe("In game", () => {
	test("a sync that raises the pass level says so once", async () => {
		expect(await sync(0, 3)).toBeNull();
		const news = await sync(12_430, 3);
		expect(news).toEqual({
			level: 17,
			waiting: sitePass(clock).rewards.filter(
				(reward) => reward.track === "free" && reward.level <= 17
			).length,
		});
		expect(await sync(12_430, 3)).toBeNull();
		setSession({ user: merc });
		await claim("season-3-free-1-metal-1");
		const next = await sync(battlePassXpForLevel(18), 3);
		expect(next?.level).toBe(18);
		// Everything up to 18, less the one claimed.
		expect(next?.waiting).toBe(
			sitePass(clock).rewards.filter(
				(reward) => reward.track === "free" && reward.level <= 18
			).length - 1
		);
	});
});

describe("Indexes", () => {
	// MongoDB reads the keys of an index in the order written, and an equal
	// check on two objects does not see their order: the keys are compared as
	// lists. steamId first is what readClaims needs and what production has.
	test("the claims index is steamId, then rewardId, and unique", async () => {
		expect(Object.keys(SEASON_PASS_CLAIM_INDEX)).toEqual([
			"steamId",
			"rewardId",
		]);
		const made: { collection: string; keys: string[]; options: unknown }[] = [];
		const db = {
			collection: (name: string) => ({
				createIndex: (keys: object, options?: unknown) => {
					made.push({ collection: name, keys: Object.keys(keys), options });
					return Promise.resolve("");
				},
			}),
		};
		await Effect.runPromise(
			ensureSeasonPassIndexes.pipe(
				Effect.provideService(
					Database,
					Database.of({
						run: (query) => Effect.promise(() => query(db as never)),
					})
				)
			)
		);
		expect(made).toContainEqual({
			collection: SEASON_PASS_CLAIMS,
			keys: ["steamId", "rewardId"],
			options: { unique: true },
		});
	});
});
