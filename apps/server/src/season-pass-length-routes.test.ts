import { describe, expect, test } from "bun:test";
import {
	battlePassXpForLevel,
	DEFAULT_ADMIN_CONFIG,
	passForSeason,
	resolveSeason,
	type SeasonConfig,
} from "@renown/game-data";

import {
	claim,
	clock,
	database,
	merc,
	mountSeasonPassRoutes,
	pass,
	setSession,
	sync,
} from "./season-pass-routes-harness";
import { MONTHLY_FROM_AUGUST } from "./test-helpers/seasons";

// The pass is as long as the season config's passLevels, also when the
// stored tunables still carry the retired seasons.passLevels (live had 50
// beside a season of 100, so no merc passed level 50). Example data only.

mountSeasonPassRoutes();

/** Admin's saved season and the tunables document as live stored it. */
async function saveConfig(season: SeasonConfig): Promise<void> {
	database.clear("renown_game_config");
	await database.collection("renown_game_config").insertOne({
		...DEFAULT_ADMIN_CONFIG,
		_id: "current",
		season,
		tunables: { seasons: { passLevels: 50 } },
	});
}

/** The free reward on the last level of the pass in force. */
function lastFreeReward(season: SeasonConfig) {
	const sitePass = passForSeason(resolveSeason(season, new Date(clock)));
	const reward = sitePass.rewards.find(
		(entry) => entry.track === "free" && entry.level === sitePass.levels
	);
	if (!reward) {
		throw new Error("No free reward on the last level");
	}
	return { levels: sitePass.levels, reward };
}

describe("The pass length is the season's", () => {
	test("a season of 100 reaches level 100 and pays its reward when the stored tunable still says 50", async () => {
		const season = { ...MONTHLY_FROM_AUGUST, passLevels: 100 };
		await saveConfig(season);
		const { levels, reward } = lastFreeReward(season);
		expect(levels).toBe(100);
		const news = await sync(battlePassXpForLevel(100), 3);
		expect(news?.level).toBe(100);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer.level).toBe(100);
		expect(answer.xpToNext).toBe(0);
		const claimed = await claim(reward.id);
		expect(claimed.status).toBe(200);
		expect(claimed.data.claimed).toContain(reward.id);
		expect(
			database
				.documents("renown_season_pass_claims")
				.filter((doc) => doc.level === 100)
		).toHaveLength(1);
	});

	test("level 51 is reached with its XP, not held at 50", async () => {
		await saveConfig({ ...MONTHLY_FROM_AUGUST, passLevels: 100 });
		await sync(battlePassXpForLevel(51), 3);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer.level).toBe(51);
		expect(answer.xpToNext).toBe(
			battlePassXpForLevel(52) - battlePassXpForLevel(51)
		);
	});

	test("a season of 60 caps at 60", async () => {
		const season = { ...MONTHLY_FROM_AUGUST, passLevels: 60 };
		await saveConfig(season);
		const { levels, reward } = lastFreeReward(season);
		expect(levels).toBe(60);
		await sync(battlePassXpForLevel(100), 3);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer.level).toBe(60);
		expect(answer.xpToNext).toBe(0);
		expect((await claim(reward.id)).status).toBe(200);
	});
});
