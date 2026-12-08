import { describe, expect, test } from "bun:test";
import {
	battlePassProgress,
	battlePassXpForLevel,
	isBattlePassThemeId,
	isPremiumColumnMode,
	MAX_PASS_LEVELS,
} from "@renown/game-data";

import {
	claim,
	clock,
	DECEMBER,
	EMAIL_ONLY,
	LAST_NOVEMBER_MINUTE,
	merc,
	mountSeasonPassRoutes,
	pass,
	request,
	setClock,
	setSession,
	sitePass,
	sync,
} from "./season-pass-routes-harness";

// Who can see the season pass, and its level and season. Claiming and the
// in-game news are in season-pass-claim-routes.test.ts.

mountSeasonPassRoutes();

/**
 * The site's parser, as apps/web/src/components/season-pass-view.ts
 * (renown-redesign) has it: what the API answers must read as a pass state.
 */
function parseSeasonPassState(value: unknown) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return null;
	}
	const record = value as Record<string, unknown>;
	const whole = (field: unknown) =>
		typeof field === "number" && Number.isFinite(field)
			? Math.max(0, Math.floor(field))
			: null;
	const seasonId =
		typeof record.seasonId === "string" && record.seasonId.trim()
			? record.seasonId.trim()
			: null;
	const level = whole(record.level);
	if (!seasonId || level === null) {
		return null;
	}
	const claimed = Array.isArray(record.claimed)
		? [
				...new Set(
					record.claimed.filter(
						(id): id is string => typeof id === "string" && id.length > 0
					)
				),
			]
		: [];
	const safeLevel = Math.min(MAX_PASS_LEVELS, Math.max(1, level));
	const step =
		safeLevel >= MAX_PASS_LEVELS
			? 0
			: battlePassXpForLevel(safeLevel + 1) - battlePassXpForLevel(safeLevel);
	return {
		claimed,
		level: safeLevel,
		premium: record.premium === true,
		premiumColumn: isPremiumColumnMode(record.premiumColumn)
			? record.premiumColumn
			: null,
		seasonId,
		theme: isBattlePassThemeId(record.theme) ? record.theme : null,
		xp: whole(record.xp) ?? battlePassXpForLevel(safeLevel),
		xpToNext:
			safeLevel >= MAX_PASS_LEVELS
				? 0
				: Math.min(whole(record.xpToNext) ?? 0, step),
	};
}

describe("Who can see the pass", () => {
	test("signed out: 401 for the pass and for a claim", async () => {
		expect((await request("/api/renown/season-pass")).status).toBe(401);
		expect((await claim("season-3-free-1-metal-1")).status).toBe(401);
	});

	test("an account without Steam sees level 1 and cannot claim", async () => {
		setSession({ user: EMAIL_ONLY });
		const answer = await pass();
		expect(answer).toMatchObject({
			claimed: [],
			level: 1,
			seasonId: "season-3",
			steam: false,
			xp: 0,
		});
		expect((await claim("season-3-free-1-metal-1")).status).toBe(409);
	});

	test("a merc with Steam is told its claims can go through", async () => {
		setSession({ user: merc });
		expect(await pass()).toMatchObject({ steam: true });
	});

	test("a claim from another site is refused", async () => {
		setSession({ user: merc });
		const response = await request("/api/renown/season-pass/claim", {
			body: JSON.stringify({ rewardId: "season-3-free-1-metal-1" }),
			headers: {
				"content-type": "application/json",
				origin: "https://example.invalid",
			},
			method: "POST",
		});
		expect(response.status).toBe(403);
	});
});

describe("Level and season", () => {
	test("the pass level comes from this season's XP", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		const answer = await pass();
		expect(answer).toMatchObject({
			level: 17,
			seasonId: "season-3",
			theme: "foundry",
			xp: 12_430,
			xpToNext: 320,
		});
		const { levels } = sitePass(clock);
		expect(battlePassProgress(12_430, levels).level).toBe(17);
		// Past its last level the pass stops there.
		await sync(200_000, 3);
		expect(await pass()).toMatchObject({
			level: levels,
			xpToNext: 0,
		});
	});

	test("the theme switches by itself when the month changes", async () => {
		await sync(20_000, 3);
		setSession({ user: merc });
		await claim("season-3-free-1-metal-1");
		setClock(LAST_NOVEMBER_MINUTE);
		const november = await pass();
		expect(november).toMatchObject({ seasonId: "season-3", theme: "foundry" });
		expect(november.claimed).toEqual(["season-3-free-1-metal-1"]);

		setClock(DECEMBER);
		const december = await pass();
		expect(december).toMatchObject({
			claimed: [],
			level: 1,
			seasonId: "season-4",
			theme: "smissmas",
			xp: 0,
		});
		// Last season's XP does not count in the new one.
		await sync(20_000, 3);
		expect((await pass()).level).toBe(1);
	});

	test("the answer reads as a pass state in the site's parser", async () => {
		await sync(12_430, 3);
		setSession({ user: merc });
		await claim("season-3-free-1-metal-1");
		const answer = await pass();
		expect(parseSeasonPassState(answer)).toEqual({
			claimed: ["season-3-free-1-metal-1"],
			level: 17,
			premium: false,
			premiumColumn: "hidden",
			seasonId: "season-3",
			theme: "foundry",
			xp: 12_430,
			xpToNext: 320,
		});
		// Every id the API gives is one the site draws for the same season.
		const ids = new Set(sitePass(clock).rewards.map((reward) => reward.id));
		expect(answer.claimed.every((id) => ids.has(id))).toBe(true);
		const claimed = await claim("season-3-free-2-stamp-foundry-gate");
		expect(parseSeasonPassState(claimed.data)?.claimed).toContain(
			"season-3-free-2-stamp-foundry-gate"
		);
	});
});
