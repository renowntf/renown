import { describe, expect, test } from "bun:test";
import {
	battlePassXpForLevel,
	DEFAULT_ADMIN_CONFIG,
	DUTY_MAX_REROLLS,
} from "@renown/game-data";
import {
	claim,
	clock,
	DECEMBER,
	database,
	JANUARY,
	merc,
	mountSeasonPassRoutes,
	pass,
	setClock,
	setSession,
	sitePass,
	sync,
	wallet,
} from "./season-pass-routes-harness";
import { crash, interruptedDb } from "./test-helpers/interrupted-db";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";

// A claim made in its season whose payout failed, and the season changed
// before the merc tried again (renown#1211). Example data only.

mountSeasonPassRoutes();

// Loaded after the harness has mocked the database and the env.
const { claimSeasonPassReward, SEASON_PASS_CLAIMS } = await import(
	"./season-pass-store"
);

const NEVER_CLAIMED = "No such reward this season";

/** Claims a December reward, cut off at write `nth` to the collection. */
async function claimCutOff(rewardId: string, name: string, nth: number) {
	const lost = interruptedDb(database, name, nth, crash);
	await expect(
		claimSeasonPassReward(
			lost,
			merc.steamId,
			{ ...DEFAULT_ADMIN_CONFIG, season: MONTHLY_FROM_AUGUST },
			rewardId,
			new Date(clock)
		)
	).rejects.toThrow();
}

/** December, with every level of its pass reached. */
async function playDecember() {
	setClock(DECEMBER);
	await sync(battlePassXpForLevel(sitePass(clock).levels), 4);
	setSession({ user: merc });
}

function freeReward(kind: string) {
	const reward = sitePass(DECEMBER).rewards.find(
		(entry) => entry.track === "free" && entry.kind === kind
	);
	if (!reward) {
		throw new Error(`No free ${kind}`);
	}
	return reward;
}

function storedClaim(rewardId: string) {
	return database
		.documents(SEASON_PASS_CLAIMS)
		.find((doc) => doc.rewardId === rewardId);
}

function pocket() {
	return database
		.documents("renown_daily_duty")
		.find((doc) => doc._id === merc.steamId)?.rerolls;
}

function fillPocket(rerolls: number) {
	database.clear("renown_daily_duty");
	database.seed("renown_daily_duty", [
		{ _id: merc.steamId, lastDay: null, rerolls, streak: 0, total: 0 },
	]);
}

describe("A claim still owed when its season ends", () => {
	// Cut off before the payout, and after it but before it was marked paid.
	for (const [when, name, nth] of [
		["before", "renown_reward_grants", 1],
		["after", SEASON_PASS_CLAIMS, 2],
	] as const) {
		test(`cut off ${when} the payout, a title is paid once`, async () => {
			await playDecember();
			const title = freeReward("title");
			await claimCutOff(title.id, name, nth);
			expect(storedClaim(title.id)?.paidAt).toBeNull();

			setClock(JANUARY);
			for (let visits = 0; visits < 2; visits++) {
				// biome-ignore lint/performance/noAwaitInLoops: one visit after the other.
				const january = await pass();
				expect(january.seasonId).toBe("season-5");
				expect(january.claimed).toEqual([]);
				expect(january.items).toEqual([
					expect.objectContaining({
						cosmeticId: title.cosmeticId,
						quality: "vintage",
						rewardId: title.id,
					}),
				]);
			}
			expect(wallet()?.owned).toContain(title.cosmeticId ?? "");
			expect(
				database
					.documents("renown_reward_grants")
					.filter((grant) => grant.source === "season-pass")
			).toHaveLength(1);
		});
	}

	test("bars that were credited already are not credited again", async () => {
		await playDecember();
		const bars = freeReward("bars");
		const before = wallet()?.bars ?? 0;
		await claimCutOff(bars.id, SEASON_PASS_CLAIMS, 2);
		expect(wallet()?.bars).toBe(before + (bars.amount ?? 0));

		setClock(JANUARY);
		await pass();
		await pass();
		expect(wallet()?.bars).toBe(before + (bars.amount ?? 0));
		expect(storedClaim(bars.id)?.paidAt).toEqual(new Date(JANUARY));
	});

	test("a Contract Reroll waits for room in the pocket", async () => {
		await playDecember();
		fillPocket(0);
		const reroll = freeReward("contractReroll");
		await claimCutOff(reroll.id, "renown_daily_duty", 1);
		// The pocket took nothing of it, and is full by January.
		fillPocket(DUTY_MAX_REROLLS);

		setClock(JANUARY);
		await pass();
		expect(pocket()).toBe(DUTY_MAX_REROLLS);
		expect(storedClaim(reroll.id)?.paidAt).toBeNull();

		fillPocket(0);
		await pass();
		await pass();
		expect(pocket()).toBe(reroll.amount ?? 1);
		expect(storedClaim(reroll.id)?.paidAt).toEqual(new Date(JANUARY));
	});

	test("in its own season it stays open for the merc to claim", async () => {
		await playDecember();
		const title = freeReward("title");
		await claimCutOff(title.id, "renown_reward_grants", 1);
		expect((await pass()).claimed).not.toContain(title.id);
		expect(storedClaim(title.id)?.paidAt).toBeNull();
		expect((await claim(title.id)).data.claimed).toContain(title.id);
	});

	test("a reward that was never claimed still ends with its season", async () => {
		await playDecember();
		const title = freeReward("title");
		setClock(JANUARY);
		const late = await claim(title.id);
		expect(late.status).toBe(400);
		expect(late.data.error).toBe(NEVER_CLAIMED);
		expect((await pass()).items).toEqual([]);
		expect(database.documents(SEASON_PASS_CLAIMS)).toHaveLength(0);
	});
});
