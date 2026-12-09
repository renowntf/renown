import { describe, expect, test } from "bun:test";

import {
	BATTLE_PASS_MILESTONE_EVERY,
	BATTLE_PASS_THEME_IDS,
	type BattlePassDefinition,
	type BattlePassThemeId,
	battlePassDaysLeft,
	battlePassProgress,
	battlePassRewardQuality,
	battlePassSeasonAt,
	battlePassSeasonEnd,
	battlePassThemeOf,
	battlePassXpForLevel,
	COSMETIC_CATALOG,
	type CosmeticItem,
	casualXpRequiredForLevel,
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	getPortalSnapshot,
	isBattlePassOver,
	MAX_PASS_LEVELS,
	PREMIUM_REWARD_KINDS,
	passForSeason,
	passHeadline,
	passLevelsOf,
	passRewardsAt,
	passRewardsUpTo,
	premiumColumnOf,
	resolveSeason,
	SANTA_HAT,
	SEASON_PASS_REWARDS,
	SHOP_ITEMS,
	SMISSMAS_REWARDS,
	shownCosmeticCatalog,
	TF2_ASSET_REWARD_KINDS,
} from "../src/index";

const PREMIUM_TRACK = /premium track/i;

const SEASON_START: Record<BattlePassThemeId, string> = {
	foundry: "2027-02-01",
	"scream-fortress": "2026-10-01",
	smissmas: "2026-12-01",
	summer: "2027-07-01",
};

function passOf(theme: BattlePassThemeId, number = 4): BattlePassDefinition {
	return passForSeason({
		id: `season-${number}`,
		number,
		startDate: SEASON_START[theme],
		theme: "auto",
	});
}

const PASSES = BATTLE_PASS_THEME_IDS.map((theme) => passOf(theme));

describe("season battle pass content", () => {
	test("each season month picks its theme", () => {
		expect(PASSES.map((pass) => pass.theme)).toEqual([
			...BATTLE_PASS_THEME_IDS,
		]);
		expect(battlePassThemeOf("winter", "2027-04-01")).toBe("smissmas");
		expect(battlePassThemeOf("halloween", "2027-04-01")).toBe(
			"scream-fortress"
		);
		expect(battlePassThemeOf(undefined, "2027-03-01")).toBe("foundry");
		expect(
			battlePassThemeOf("auto", "2027-04-01", "Season 4 · Smissmas 2026")
		).toBe("smissmas");
	});

	test("an open-ended season runs on as a monthly chain", () => {
		// A season saved without an end date, as the preseason was.
		const season = {
			...DEFAULT_SEASON,
			endDate: null,
			id: "season-0",
			label: "Season 0 · The Foundry",
			number: 0,
			startDate: "2026-08-01",
			theme: "auto" as const,
		};
		const november = battlePassSeasonAt(
			season,
			new Date("2026-11-29T12:00:00Z")
		);
		expect(november.id).toBe("season-3");
		expect(passForSeason(november).theme).toBe("foundry");
		const december = passForSeason(
			battlePassSeasonAt(season, new Date("2026-12-05T12:00:00Z"))
		);
		expect(december.seasonId).toBe("season-4");
		expect(december.label).toBe("Season 4 · Smissmas 2026");
		expect(december.endDate).toBe("2026-12-31");
		// The API's season id wins over the clock.
		expect(
			battlePassSeasonAt(season, new Date("2026-11-29"), "season-4").id
		).toBe("season-4");
		// The first month is the saved season itself.
		expect(battlePassSeasonAt(season, new Date("2026-08-20")).id).toBe(
			"season-0"
		);
		// A season with an end date is taken as the API sent it.
		const pinned = { ...season, endDate: "2026-12-31" };
		expect(battlePassSeasonAt(pinned, new Date("2027-03-01"))).toBe(pinned);
	});

	test("names the season the way the schedule does", () => {
		expect(passOf("smissmas").label).toBe("Season 4 · Smissmas 2026");
		expect(passOf("scream-fortress", 2).label).toBe(
			"Season 2 · Scream Fortress 2026"
		);
		expect(passOf("foundry", 6).label).toBe("Season 6 · February 2027");
		expect(passForSeason(DEFAULT_SEASON).label).toBe(DEFAULT_SEASON.label);
	});

	test("the launch season wears the Smissmas pass to its last day", () => {
		const launch = passForSeason(DEFAULT_SEASON);
		expect(launch.theme).toBe("smissmas");
		expect(launch.endDate).toBe("2027-01-15");
		const hat = launch.rewards.find(
			(reward) => reward.cosmeticId === SANTA_HAT.id
		);
		expect(hat?.level).toBe(SANTA_HAT.passLevel);
		// The first monthly season after it is not Smissmas.
		const next = passForSeason({
			id: "season-2",
			number: 2,
			startDate: "2027-01-16",
		});
		expect(next.theme).toBe("foundry");
		expect(next.label).toBe("Season 2 · January 2027");
	});

	for (const pass of PASSES) {
		describe(pass.theme, () => {
			test("has the season's levels and a free reward on every one", () => {
				expect(pass.levels).toBe(DEFAULT_SEASON.passLevels);
				for (let level = 1; level <= pass.levels; level++) {
					expect(passRewardsAt(pass, level, "free").length).toBeGreaterThan(0);
				}
				expect(
					pass.rewards.every(
						(reward) => reward.level >= 1 && reward.level <= pass.levels
					)
				).toBe(true);
			});

			test("reward ids are unique and carry the season", () => {
				const ids = pass.rewards.map((reward) => reward.id);
				expect(new Set(ids).size).toBe(ids.length);
				expect(ids.every((id) => id.startsWith(`${pass.seasonId}-`))).toBe(
					true
				);
			});

			test("premium holds only art drawn for Renown", () => {
				const premium = pass.rewards.filter(
					(reward) => reward.track === "premium"
				);
				expect(premium.length).toBeGreaterThan(0);
				for (const reward of premium) {
					expect(TF2_ASSET_REWARD_KINDS).not.toContain(reward.kind);
					expect(PREMIUM_REWARD_KINDS).toContain(reward.kind);
					expect(reward.origin).toBe("renown");
					expect(reward.cosmeticId).not.toBeNull();
					expect(reward.amount).toBeUndefined();
				}
			});

			test("TF2-asset kinds are always marked as TF2 art or are Renown paints", () => {
				for (const reward of pass.rewards) {
					if (reward.origin === "tf2") {
						expect(reward.track).toBe("free");
					}
					if (["hat", "sheen", "noisemaker", "pose"].includes(reward.kind)) {
						expect(reward.origin).toBe("tf2");
					}
				}
			});

			test("a milestone every ten levels, a headline at the end", () => {
				for (const reward of pass.rewards) {
					expect(reward.milestone).toBe(
						reward.level % BATTLE_PASS_MILESTONE_EVERY === 0
					);
				}
				for (
					let level = BATTLE_PASS_MILESTONE_EVERY;
					level <= pass.levels;
					level += BATTLE_PASS_MILESTONE_EVERY
				) {
					const free = passRewardsAt(pass, level, "free");
					// A cosmetic up to 40 and on the last level, and a Refined Metal
					// on every milestone.
					expect(free.some((reward) => reward.cosmeticId !== null)).toBe(
						level <= 40 || level === pass.levels
					);
					expect(
						free.some(
							(reward) => reward.kind === "metal" && reward.amount === 9
						)
					).toBe(true);
				}
				const headline = passHeadline(pass);
				expect(headline.length).toBeGreaterThanOrEqual(3);
				expect(
					headline.every(
						(reward) => reward.level === pass.levels && reward.track === "free"
					)
				).toBe(true);
				expect(headline.some((reward) => reward.kind === "profileEffect")).toBe(
					true
				);
			});

			test("no boosts, nothing for combat, nothing from the shop", () => {
				const shop = new Set(SHOP_ITEMS.map((item) => item.id));
				for (const reward of pass.rewards) {
					expect(reward.label.toLowerCase()).not.toMatch(/boost|token|xp\b/);
					if (reward.cosmeticId) {
						expect(shop.has(reward.cosmeticId)).toBe(false);
					}
				}
			});

			test("season items age, metal and rerolls do not", () => {
				for (const reward of pass.rewards) {
					const plain =
						reward.kind === "metal" || reward.kind === "contractReroll";
					expect(reward.season).toBe(plain ? null : pass.seasonId);
					expect(battlePassRewardQuality(reward, true)).toBe(
						plain ? reward.quality : "vintage"
					);
					expect(battlePassRewardQuality(reward, false)).toBe(reward.quality);
				}
			});
		});
	}

	test("Smissmas headline: festive frame, Smissmas Spirit and Smissmas Snow", () => {
		const headline = passHeadline(passOf("smissmas"));
		expect(
			headline.map((reward) => reward.kind).sort((a, b) => a.localeCompare(b))
		).toEqual(["frame", "paint", "profileEffect"]);
		const paint = headline.find((reward) => reward.kind === "paint");
		// The same paint the Smissmas contract pays, not a second copy of it.
		expect(paint?.cosmeticId).toBe("smissmas-paint-spirit");
		expect(paint?.colors).toEqual(
			SMISSMAS_REWARDS.find((reward) => reward.id === "smissmas-paint-spirit")
				?.colors
		);
		expect(
			headline.find((reward) => reward.kind === "profileEffect")?.look
		).toBe("smissmas-snow");
	});

	test("Smissmas level 10 pays the season's Santa hat, the contract's own item", () => {
		const pass = passOf("smissmas");
		const hats = pass.rewards.filter((reward) => reward.kind === "hat");
		expect(hats.length).toBe(1);
		const hat = hats[0];
		expect(hat?.level).toBe(SANTA_HAT.passLevel);
		expect(hat?.track).toBe("free");
		expect(hat?.milestone).toBe(true);
		// The same item the Stocking stuffers contract pays, not a second copy.
		expect(hat?.cosmeticId).toBe(SANTA_HAT.id);
		expect(hat?.label).toBe(SANTA_HAT.label);
		expect(hat?.image).toBe(SANTA_HAT.image);
		expect(hat?.classes).toEqual([]);
		// TF2's own hat: earned on the free column, Genuine like event rewards.
		expect(hat?.origin).toBe("tf2");
		expect(hat?.quality).toBe("genuine");
		expect(
			SMISSMAS_REWARDS.find((reward) => reward.id === SANTA_HAT.id)?.contractId
		).toBe("smissmas-stocking-stuffers");
	});

	test("claims never carry over: a new season has new ids", () => {
		const december = passOf("smissmas", 4);
		const nextDecember = passOf("smissmas", 16);
		const ids = new Set(december.rewards.map((reward) => reward.id));
		expect(nextDecember.rewards.some((reward) => ids.has(reward.id))).toBe(
			false
		);
		// The catalog item is the same one, stamped with another season.
		expect(nextDecember.rewards[1]?.cosmeticId).toBe(
			december.rewards[1]?.cosmeticId
		);
	});

	test("passRewardsUpTo counts free rewards, premium only with the column", () => {
		const pass = passOf("smissmas");
		const free = passRewardsUpTo(pass, 17);
		expect(
			free.every((reward) => reward.track === "free" && reward.level <= 17)
		).toBe(true);
		const withPremium = passRewardsUpTo(pass, 17, { premium: true });
		expect(
			withPremium.filter((reward) => reward.track === "premium")
		).toHaveLength(3);
		expect(passRewardsUpTo(pass, 0)).toEqual([]);
		expect(passRewardsUpTo(pass, 999)).toHaveLength(
			pass.rewards.filter((reward) => reward.track === "free").length
		);
	});

	test("the premium column is hidden until the season config turns it on", () => {
		// Renown Plus is not on sale, so a season that does not say hides it.
		expect(DEFAULT_SEASON.premiumColumn).toBeUndefined();
		expect(premiumColumnOf(DEFAULT_SEASON)).toBe("hidden");
		// The old greyed "preview" was a placeholder: it reads as hidden.
		expect(premiumColumnOf({ premiumColumn: "preview" })).toBe("hidden");
		expect(premiumColumnOf({ premiumColumn: "on" })).toBe("on");
		expect(premiumColumnOf({ premiumColumn: "sold" })).toBe("hidden");
	});

	test("the public snapshot sends no premium item while the column is hidden", () => {
		const day = new Date("2026-12-07T04:00:00Z");
		const hidden = getPortalSnapshot(day).seasonPassRewards;
		expect(hidden.length).toBe(SEASON_PASS_REWARDS.length);
		expect(hidden.some((reward) => "premium" in reward)).toBe(false);
		const shown = getPortalSnapshot(day, {
			season: { ...DEFAULT_SEASON, premiumColumn: "on" },
		}).seasonPassRewards;
		expect(shown).toEqual([...SEASON_PASS_REWARDS]);
	});

	test("the Locker catalog carries no premium column item while it is hidden", () => {
		const premiumTrack = (item: CosmeticItem) =>
			item.source.kind === "earned" &&
			item.source.rule.type === "pass" &&
			item.source.rule.pass.endsWith("-premium");
		expect(COSMETIC_CATALOG.some(premiumTrack)).toBe(true);
		const hidden = shownCosmeticCatalog(COSMETIC_CATALOG, DEFAULT_SEASON);
		expect(hidden.some(premiumTrack)).toBe(false);
		expect(JSON.stringify(hidden)).not.toMatch(PREMIUM_TRACK);
		expect(hidden).toHaveLength(
			COSMETIC_CATALOG.filter((item) => !premiumTrack(item)).length
		);
		const shown = shownCosmeticCatalog(COSMETIC_CATALOG, {
			premiumColumn: "on",
		});
		expect(shown).toEqual(COSMETIC_CATALOG);
	});

	test("the switch carries over to the automated season in force", () => {
		const saved = {
			...DEFAULT_SEASON,
			premiumColumn: "on" as const,
		};
		const later = resolveSeason(saved, new Date("2027-03-10T12:00:00Z"));
		expect(later.id).not.toBe(saved.id);
		expect(premiumColumnOf(later)).toBe("on");
	});
});

describe("season battle pass pace and dates", () => {
	test("levels follow the season's Casual curve up to 50, then 1,250 a level", () => {
		for (let level = 1; level <= 50; level++) {
			expect(battlePassXpForLevel(level)).toBe(casualXpRequiredForLevel(level));
		}
		expect(battlePassXpForLevel(50)).toBe(48_750);
		expect(battlePassXpForLevel(MAX_PASS_LEVELS)).toBe(111_250);
	});

	test("progress at level 17 and at the cap of the season's pass", () => {
		const levels = passLevelsOf(DEFAULT_SEASON);
		const xp = battlePassXpForLevel(17) + 430;
		expect(battlePassProgress(xp, levels)).toEqual({
			level: 17,
			xpForLevel: 750,
			xpIntoLevel: 430,
			xpToNext: 320,
		});
		expect(battlePassProgress(0, levels).level).toBe(1);
		expect(battlePassProgress(1_000_000, levels)).toEqual({
			level: levels,
			xpForLevel: 0,
			xpIntoLevel: 0,
			xpToNext: 0,
		});
	});

	test("a pass of 60 levels stops at 60", () => {
		expect(battlePassProgress(1_000_000, 60)).toEqual({
			level: 60,
			xpForLevel: 0,
			xpIntoLevel: 0,
			xpToNext: 0,
		});
		expect(battlePassProgress(battlePassXpForLevel(59), 60).level).toBe(59);
	});

	test("level 50 is reachable in a month of casual play", () => {
		// About 17 missions a month at roughly 2,000 XP each at 1x, with the
		// weekly 2x bank on about half of them (see season-pass.ts).
		const monthXp = 17 * 2000 + 8 * 2000;
		expect(monthXp).toBeGreaterThanOrEqual(battlePassXpForLevel(50));
	});

	test("a season ends one calendar month after it starts", () => {
		expect(battlePassSeasonEnd({ startDate: "2026-12-01" })).toBe("2026-12-31");
		expect(battlePassSeasonEnd({ startDate: "2027-01-31" })).toBe("2027-02-27");
		expect(
			battlePassSeasonEnd({ endDate: "2026-12-20", startDate: "2026-12-01" })
		).toBe("2026-12-20");
		const pass = passOf("smissmas");
		expect(pass.endDate).toBe("2026-12-31");
		expect(battlePassDaysLeft(pass, new Date("2026-12-01T10:00:00Z"))).toBe(31);
		expect(battlePassDaysLeft(pass, new Date("2026-12-31T23:00:00Z"))).toBe(1);
		expect(isBattlePassOver(pass, new Date("2027-01-01T00:00:01Z"))).toBe(true);
	});

	test("the old reward list stays for the admin and the play card", () => {
		expect(SEASON_PASS_REWARDS).toBe(DEFAULT_ADMIN_CONFIG.seasonPassRewards);
	});
});

describe("R-23: the pass is as long as the season config says", () => {
	test("the pass length is the season config's, at most the cap", () => {
		expect(passForSeason(DEFAULT_SEASON).levels).toBe(
			DEFAULT_SEASON.passLevels
		);
		expect(passLevelsOf({ passLevels: 60 })).toBe(60);
		expect(passLevelsOf({ passLevels: MAX_PASS_LEVELS + 50 })).toBe(
			MAX_PASS_LEVELS
		);
		expect(passLevelsOf({})).toBe(DEFAULT_SEASON.passLevels);
	});

	test("a later season of the automated chain keeps the pass length", () => {
		const later = battlePassSeasonAt(
			{ ...DEFAULT_SEASON, endDate: null, passLevels: 60 },
			new Date("2027-03-10T12:00:00Z")
		);
		expect(later.id).not.toBe(DEFAULT_SEASON.id);
		expect(passForSeason(later).levels).toBe(60);
	});

	test("a season with fewer levels has a shorter pass, headline on its last", () => {
		const short = passForSeason({ ...DEFAULT_SEASON, passLevels: 30 });
		expect(short.levels).toBe(30);
		expect(passHeadline(short).every((reward) => reward.level === 30)).toBe(
			true
		);
		expect(Math.max(...short.rewards.map((reward) => reward.level))).toBe(30);
	});

	test("levels after 50 pay metal or a reroll, never a made-up item", () => {
		const pass = passForSeason(DEFAULT_SEASON);
		const late = pass.rewards.filter(
			(reward) => reward.level > 50 && reward.level < pass.levels
		);
		expect(late.length).toBeGreaterThan(0);
		expect(
			late.every(
				(reward) => reward.kind === "metal" || reward.kind === "contractReroll"
			)
		).toBe(true);
	});
});
