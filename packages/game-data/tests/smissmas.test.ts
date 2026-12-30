import { describe, expect, test } from "bun:test";

import {
	COSMETIC_CATALOG,
	cosmeticItem,
	DEFAULT_ADMIN_CONFIG,
	DEFAULT_SEASON,
	getPortalSnapshot,
	isSmissmasContract,
	resolveSeasonalTheme,
	robotById,
	robotFestiveWeapon,
	robotLoadoutOn,
	SANTA_HAT,
	SEASON_CONTRACTS,
	seasonalThemeById,
	seasonDisplayLabel,
	seasonThemeSetting,
	SHOP_ITEMS,
	SMISSMAS_BADGES,
	SMISSMAS_CONTRACTS,
	SMISSMAS_EMBLEMS,
	SMISSMAS_REWARDS,
	SMISSMAS_SEASON_NAME,
	SMISSMAS_YEAR,
	withHolidayContracts,
} from "../src/index";

const AUTUMN = new Date("2026-09-15T12:00:00.000Z");
const CHRISTMAS = new Date("2026-12-25T12:00:00.000Z");

// Stats the game server already reports for every merc.
const TRACKED_STATS = new Set([
	"robotsKilled",
	"revives",
	"creditsCollected",
	"healing",
	"giantsKilled",
	"tanksDestroyed",
	"sentryBustersDestroyed",
	"bombResets",
	"wavesCleared",
	"missionsCompleted",
]);

// The monthly schedule's December season (Engineering's season-schedule.ts).
const SMISSMAS_SEASON = {
	...DEFAULT_SEASON,
	endDate: "2026-12-31",
	id: "season-4",
	label: "Season 4 · Smissmas 2026",
	number: 4,
	startDate: "2026-12-01",
};

describe("Smissmas theme setting", () => {
	test("the default is auto: Smissmas from 1 December, not before", () => {
		expect(DEFAULT_SEASON.theme).toBe("auto");
		expect(seasonThemeSetting(DEFAULT_SEASON)).toBe("auto");
		expect(getPortalSnapshot(AUTUMN).seasonalTheme.id).toBe("foundry");
		expect(
			getPortalSnapshot(new Date("2026-11-30T23:59:00.000Z")).seasonalTheme.id
		).toBe("foundry");
		expect(
			getPortalSnapshot(new Date("2026-12-01T00:00:00.000Z")).seasonalTheme.id
		).toBe("winter");
		expect(getPortalSnapshot(CHRISTMAS).seasonalTheme.id).toBe("winter");
	});

	test("a season named Smissmas wears it by the calendar, not by its name", () => {
		// The launch season runs to 15 January; winter ends on 7 January.
		expect(DEFAULT_SEASON.label).toBe("Season 1 · Smissmas");
		const at = (iso: string) =>
			resolveSeasonalTheme(DEFAULT_SEASON, new Date(iso)).id;
		expect(at("2026-12-01T00:00:00.000Z")).toBe("winter");
		expect(at("2027-01-07T23:59:00.000Z")).toBe("winter");
		expect(at("2027-01-08T00:00:00.000Z")).toBe("foundry");
		expect(at("2027-01-15T12:00:00.000Z")).toBe("foundry");
		expect(resolveSeasonalTheme(SMISSMAS_SEASON, AUTUMN).id).toBe("foundry");
		const snapshot = getPortalSnapshot(AUTUMN, {
			...DEFAULT_ADMIN_CONFIG,
			season: SMISSMAS_SEASON,
		});
		expect(snapshot.seasonalTheme.id).toBe("foundry");
		expect(snapshot.seasonContracts.some(isSmissmasContract)).toBe(false);
		const scream = {
			...SMISSMAS_SEASON,
			label: "Season 2 · Scream Fortress 2026",
		};
		expect(resolveSeasonalTheme(scream, CHRISTMAS).id).toBe("winter");
	});

	test("a stored season without the field follows the calendar", () => {
		const { theme: _theme, ...stored } = DEFAULT_SEASON;
		// A stored season with no theme field at all (cast: TypeScript sees
		// no property in common with { theme? }).
		expect(
			seasonThemeSetting(stored as Parameters<typeof seasonThemeSetting>[0])
		).toBe("auto");
		expect(resolveSeasonalTheme(stored, AUTUMN).id).toBe("foundry");
		expect(resolveSeasonalTheme(stored, CHRISTMAS).id).toBe("winter");
	});

	test("Admin can pin a theme over the name and the calendar", () => {
		const foundry = { ...SMISSMAS_SEASON, theme: "foundry" as const };
		expect(resolveSeasonalTheme(foundry, CHRISTMAS).id).toBe("foundry");
		const winter = { ...DEFAULT_SEASON, theme: "winter" as const };
		expect(resolveSeasonalTheme(winter, AUTUMN).id).toBe("winter");
	});

	test("an unknown setting falls back instead of breaking the site", () => {
		const broken = { ...DEFAULT_SEASON, theme: "easter" as unknown as "auto" };
		expect(seasonThemeSetting(broken)).toBe("auto");
		expect(seasonalThemeById("easter")).toBeNull();
		expect(seasonalThemeById("winter")?.seasonName).toBe(SMISSMAS_SEASON_NAME);
	});

	test("the season keeps its number and says Smissmas once", () => {
		const winter = seasonalThemeById("winter");
		const foundry = seasonalThemeById("foundry");
		expect(SMISSMAS_SEASON_NAME).toBe("Smissmas");
		const preseason = { label: "Season 0 · The Foundry", number: 0 };
		expect(seasonDisplayLabel(preseason, winter)).toBe("Season 0 · Smissmas");
		expect(seasonDisplayLabel(DEFAULT_SEASON, winter)).toBe(
			"Season 1 · Smissmas"
		);
		expect(seasonDisplayLabel(SMISSMAS_SEASON, winter)).toBe(
			"Season 4 · Smissmas 2026"
		);
		expect(seasonDisplayLabel(DEFAULT_SEASON, foundry)).toBe(
			DEFAULT_SEASON.label
		);
	});

	test("a robot's Festive weapon is the Festive version of the one in its hands", () => {
		// TF2's Festive models, as the cosmetics manifest lists them.
		const festive = [
			{
				model: "models/weapons/c_models/c_minigun/c_minigun.mdl",
				name: "Festive Minigun",
			},
			{
				model:
					"models/weapons/c_models/c_grenadelauncher/c_grenadelauncher_xmas.mdl",
				name: "Festive Grenade Launcher",
			},
			{
				model: "models/weapons/c_models/c_shotgun/c_shotgun.mdl",
				name: "Festive Shotgun",
			},
		];
		const carried = (id: string, missionId?: string) => {
			const robot = robotById(id);
			expect(robot).toBeDefined();
			return (
				robotFestiveWeapon(
					robot ? robotLoadoutOn(robot, missionId) : null,
					festive
				)?.name ?? null
			);
		};
		expect(carried("heavy")).toBe("Festive Minigun");
		expect(carried("giant-deflector-heavy")).toBe("Festive Minigun");
		expect(carried("heavy-shotgun")).toBe("Festive Shotgun");
		expect(carried("demoman")).toBe("Festive Grenade Launcher");
		// A sword, a pair of gloves or fists: TF2 has no Festive version here,
		// so none is drawn, never the class's stock gun.
		expect(carried("giant-demoknight")).toBeNull();
		expect(carried("demoknight")).toBeNull();
		expect(carried("heavyweight-champ")).toBeNull();
		expect(carried("heavyweight-champ", "mvm_bigrock")).toBeNull();
		expect(carried("steel-gauntlet")).toBeNull();
		expect(carried("captain-punch")).toBeNull();
		expect(carried("sentry-buster")).toBeNull();
		expect(carried("tank")).toBeNull();
	});
});

describe("Smissmas contracts", () => {
	test("join the season board only while the winter theme is on", () => {
		// The API adds them (smissmas-store.ts), since only it knows whether
		// Admin switched Smissmas off; the snapshot itself never lists them.
		const board = (snapshot: ReturnType<typeof getPortalSnapshot>) =>
			withHolidayContracts(
				snapshot.seasonContracts,
				snapshot.seasonalTheme.id,
				snapshot.season.id
			);
		const winter = getPortalSnapshot(CHRISTMAS);
		expect(winter.seasonContracts.some(isSmissmasContract)).toBe(false);
		const festive = board(winter).filter(isSmissmasContract);
		expect(festive.map((contract) => contract.id)).toEqual(
			SMISSMAS_CONTRACTS.map((contract) => contract.id)
		);
		expect(board(winter).length).toBe(
			SEASON_CONTRACTS.length + SMISSMAS_CONTRACTS.length
		);

		const foundry = getPortalSnapshot(CHRISTMAS, {
			...DEFAULT_ADMIN_CONFIG,
			season: { ...DEFAULT_SEASON, theme: "foundry" },
		});
		expect(board(getPortalSnapshot(AUTUMN)).some(isSmissmasContract)).toBe(
			false
		);
		expect(board(foundry).some(isSmissmasContract)).toBe(false);
		expect(board(foundry).length).toBe(SEASON_CONTRACTS.length);
	});

	test("take the running season's id and never shadow an Admin contract", () => {
		const custom = { ...SMISSMAS_CONTRACTS[0]!, goal: 9, season: "season-1" };
		const board = withHolidayContracts([custom], "winter", "season-1");
		expect(board.filter((c) => c.id === custom.id)).toEqual([custom]);
		expect(board.length).toBe(SMISSMAS_CONTRACTS.length);
		expect(board.every((contract) => contract.season === "season-1")).toBe(
			true
		);
	});

	test("are season contracts on stats the game already tracks", () => {
		const ids = new Set(SEASON_CONTRACTS.map((contract) => contract.id));
		for (const contract of SMISSMAS_CONTRACTS) {
			expect(contract.cadence).toBe("season");
			expect(contract.holiday).toBe("smissmas");
			expect(contract.goal).toBeGreaterThan(0);
			expect(TRACKED_STATS.has(contract.statKey)).toBe(true);
			expect(ids.has(contract.id)).toBe(false);
			expect(SMISSMAS_EMBLEMS[contract.id]).toBeDefined();
			expect(SMISSMAS_BADGES[contract.badge.toLowerCase()]).toBeDefined();
		}
		expect(new Set(SMISSMAS_CONTRACTS.map((c) => c.id)).size).toBe(
			SMISSMAS_CONTRACTS.length
		);
	});

	test("no visible copy uses an em dash", () => {
		const copy = [
			...SMISSMAS_CONTRACTS.flatMap((c) => [c.title, c.description, c.badge]),
			...SMISSMAS_REWARDS.flatMap((r) => [r.label, r.detail]),
		];
		for (const line of copy) {
			expect(line).not.toContain("—");
		}
	});
});

describe("Smissmas rewards follow the money rule", () => {
	test("every reward is paid by a Smissmas contract", () => {
		const contracts = new Set(SMISSMAS_CONTRACTS.map((c) => c.id));
		for (const reward of SMISSMAS_REWARDS) {
			expect(contracts.has(reward.contractId)).toBe(true);
		}
		expect(new Set(SMISSMAS_REWARDS.map((r) => r.id)).size).toBe(
			SMISSMAS_REWARDS.length
		);
	});

	test("every contract pays a stamp, and the extras are on its slip", () => {
		for (const contract of SMISSMAS_CONTRACTS) {
			const paid = SMISSMAS_REWARDS.filter(
				(reward) => reward.contractId === contract.id
			);
			expect(paid.filter((reward) => reward.kind === "stamp").length).toBe(1);
			for (const extra of paid.filter((reward) => reward.kind !== "stamp")) {
				if (extra.kind === "title") {
					expect(contract.reward.title).toBe(extra.label);
				} else {
					expect(contract.reward.cosmetic).toBe(extra.id);
				}
			}
		}
		const kinds = new Set(SMISSMAS_REWARDS.map((reward) => reward.kind));
		for (const kind of ["title", "paint", "banner", "frame", "hat", "stamp"]) {
			expect(kinds.has(kind as never)).toBe(true);
		}
	});

	test("the season's hat is one dated item, paid by Stocking stuffers", () => {
		expect(SANTA_HAT.label).toBe(`Santa Hat ${SMISSMAS_YEAR}`);
		expect(SANTA_HAT.id).toBe(`smissmas-hat-santa-${SMISSMAS_YEAR}`);
		// TF2's own B.M.O.C., for every class.
		expect(SANTA_HAT.defindex).toBe(666);
		expect(SANTA_HAT.classes).toEqual([]);
		const hats = SMISSMAS_REWARDS.filter((reward) => reward.kind === "hat");
		expect(hats.length).toBe(1);
		expect(hats[0]?.id).toBe(SANTA_HAT.id);
		expect(hats[0]?.label).toBe(SANTA_HAT.label);
		expect(hats[0]?.image).toBe(SANTA_HAT.image);
		expect(hats[0]?.contractId).toBe("smissmas-stocking-stuffers");
		const contract = SMISSMAS_CONTRACTS.find(
			(entry) => entry.id === "smissmas-stocking-stuffers"
		);
		expect(contract?.reward.cosmetic).toBe(SANTA_HAT.id);
		expect(contract?.statKey).toBe("giantsKilled");
	});

	test("Smissmas Spirit paints a name in both of its colours (#674)", () => {
		const reward = SMISSMAS_REWARDS.find(
			(entry) => entry.id === "smissmas-paint-spirit"
		);
		const item = cosmeticItem("smissmas-paint-spirit");
		expect(reward?.colors).toEqual(["#b8383b", "#4c6b22"]);
		expect([item?.color, item?.color2]).toEqual([...(reward?.colors ?? [])]);
		// Every other item keeps its one colour.
		expect(
			COSMETIC_CATALOG.filter((entry) => entry.color2).map((entry) => entry.id)
		).toEqual(["smissmas-paint-spirit"]);
	});

	test("nothing is for sale and nothing makes a merc stronger", () => {
		const shop = new Set(
			SHOP_ITEMS.flatMap((item) => [
				item.id,
				item.slug,
				item.name.toLowerCase(),
			])
		);
		for (const reward of SMISSMAS_REWARDS) {
			expect(shop.has(reward.id)).toBe(false);
			expect(shop.has(reward.label.toLowerCase())).toBe(false);
		}
		for (const contract of SMISSMAS_CONTRACTS) {
			expect(contract.reward.bonusXp).toBe(0);
			expect(contract.reward.cosmetic).not.toContain("token");
		}
		// The Smissmas set is not in the paid season pass track either.
		const premium = new Set(
			DEFAULT_ADMIN_CONFIG.seasonPassRewards.map((r) => r.premium.label)
		);
		for (const reward of SMISSMAS_REWARDS) {
			expect(premium.has(reward.label)).toBe(false);
		}
	});
});
