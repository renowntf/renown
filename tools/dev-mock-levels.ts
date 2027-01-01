// Class, weapon and career levels in the mock API (see dev-mock-api.ts and
// game-data levels.ts, levels-answer.ts, level-boards.ts). EXAMPLE DATA ONLY:
// the XP, play time and counts below are made up for previews. Nothing of it
// may reach the app.
//
//   MOCK_LEVELS=open     (default) the example merc: Prestige II, 7 season
//                        stars, a Soldier at level 50 and a gold-ring Direct
//                        Hit; any merc's public page shows the same levels
//   MOCK_LEVELS=empty    nothing earned yet
//   MOCK_LEVELS=closed   answer 404, as an API from before levels
//
// Routes: GET /api/renown/levels (signed in),
// GET /api/renown/levels/player/:steamId (public), and the level scopes of
// GET /api/renown/leaderboards (scope=class&class=, classes,
// weapon&weapon=, quartermaster&class=). Other scopes pass through.

import type {
	LevelBoardMerc,
	LevelsInput,
	MasteryClassId,
	WeaponCounter,
	WeaponCounts,
} from "../packages/game-data/src/index";
import {
	buildLevelsAnswer,
	isLevelBoardScope,
	LEVEL_CLASSES,
	levelBoard,
	weaponMainCounter,
	weaponsOfClass,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { lcgSmall } from "./dev-mock/random";
import { EXAMPLE_MERC } from "./dev-mock-examples";
import { mockInRegion } from "./dev-mock-regions";

const mode = process.env.MOCK_LEVELS ?? "open";

const PLAYER_PATH = /^\/api\/renown\/levels\/player\/([^/]+)$/;

// The example merc: a Soldier main (level 50), a Medic and an Engineer on
// the side, a little of everything else.
const EXAMPLE_CLASS_XP: Partial<Record<MasteryClassId, number>> = {
	demoman: 2100,
	engineer: 28_000,
	heavy: 12_400,
	medic: 61_000,
	pyro: 5200,
	sniper: 800,
	soldier: 131_000,
	spy: 9300,
};

const EXAMPLE_CLASS_SECONDS: Partial<Record<MasteryClassId, number>> = {
	demoman: 1900,
	engineer: 61_200,
	heavy: 24_800,
	medic: 118_000,
	pyro: 9400,
	sniper: 1100,
	soldier: 412_000,
	spy: 17_600,
};

const EXAMPLE_WEAPONS: Record<string, WeaponCounts> = {
	ambassador: { headshots: 140, kills: 380 },
	"black-box": {
		crits: 610,
		giants: 96,
		kills: 2140,
		tankDamage: 61_000,
		worn: 2700,
	},
	"buff-banner": { allies: 1180, charges: 410, worn: 6100, wornGiants: 380 },
	"crusaders-crossbow": { healing: 92_000, kills: 210 },
	degreaser: { kills: 230 },
	// Soldier: the Direct Hit is at the top level, gold ring.
	"direct-hit": {
		busters: 41,
		crits: 2210,
		giants: 400,
		kills: 8620,
		tankDamage: 182_000,
		worn: 9400,
	},
	// Pyro
	"flame-thrower": { giants: 40, kills: 1260, tankDamage: 18_000 },
	"frontier-justice": { crits: 520, giants: 30, kills: 1050 },
	gunboats: { boosted: 48, uses: 340, worn: 1210, wornGiants: 60 },
	// Spy
	knife: { backstabs: 900, giants: 45, kills: 1000 },
	kritzkrieg: { charges: 96, healing: 380_000 },
	"market-gardener": { crits: 88, giants: 14, kills: 88 },
	// Medic
	"medi-gun": { charges: 300, healing: 1_480_000, worn: 4800 },
	// Heavy
	minigun: { giants: 210, kills: 3100, tankDamage: 96_000 },
	"rescue-ranger": { kills: 160 },
	"rocket-launcher": {
		crits: 240,
		giants: 51,
		kills: 1380,
		tankDamage: 24_000,
	},
	sandvich: { healing: 16_400, uses: 92, worn: 2100 },
	shotgun: { giants: 9, kills: 640 },
	// Sniper
	"sniper-rifle": { headshots: 48, kills: 90 },
	// Demoman
	"stickybomb-launcher": { giants: 22, kills: 410 },
	ubersaw: { kills: 64 },
	// Engineer
	wrench: { busters: 22, giants: 61, kills: 1940, worn: 3100 },
};

function exampleInput(steamId: string | null): LevelsInput {
	if (mode === "empty") {
		return {
			careerXp: 0,
			classSeconds: {},
			classXp: {},
			paid: [],
			seasonNumber: 1,
			seasonOvertimeXp: 0,
			steamId,
			weaponCounts: {},
		};
	}
	return {
		// Casual tier 3: Prestige II.
		careerXp: 1_150_000,
		classSeconds: EXAMPLE_CLASS_SECONDS,
		classXp: EXAMPLE_CLASS_XP,
		paid: [
			"prestige:1",
			"prestige:2",
			"star:1:5",
			"class:soldier:25",
			"class:soldier:50",
			"class:medic:25",
		],
		seasonNumber: 1,
		// Seven stars and most of the eighth.
		seasonOvertimeXp: 76_400,
		steamId,
		weaponCounts: EXAMPLE_WEAPONS,
	};
}

// ---------- The level boards: a dozen made-up mercs ----------

const BOARD_NAMES = [
	"Gunslinger Gus",
	"Sir Healsalot",
	"Pootis Prime",
	"Bonk Barrister",
	"Uber Ursula",
	"Sentry Sam",
	"Jarate Jill",
	"Kritz Kenny",
	"Huntsman Hal",
	"Sandvich Sue",
	"Crocket Carl",
	"Saxton's Intern",
];

/** How much of a weapon's kills its main count is, by what it counts. */
const MAIN_SHARE: Partial<Record<WeaponCounter, number>> = {
	backstabs: 0.7,
	blocked: 12,
	charges: 0.08,
	covered: 0.6,
	headshots: 0.45,
	healing: 900,
	saves: 0.02,
	sentryKills: 0.9,
	tankDamage: 35,
	uses: 0.2,
};

function boardMerc(name: string, index: number): LevelBoardMerc {
	// A small fixed random, so every answer is the same.
	const random = lcgSmall(index + 7);
	// Each merc has a main class and two side classes.
	const main =
		LEVEL_CLASSES[(index * 4) % LEVEL_CLASSES.length]?.id ?? "soldier";
	const sides = new Set([
		LEVEL_CLASSES[(index * 4 + 3) % LEVEL_CLASSES.length]?.id,
		LEVEL_CLASSES[(index * 4 + 7) % LEVEL_CLASSES.length]?.id,
	]);
	const classXp: Partial<Record<string, number>> = {};
	const classSeconds: Partial<Record<string, number>> = {};
	const masteryRanks: Partial<Record<string, number>> = {};
	const weaponCounts: Record<string, WeaponCounts> = {};
	for (const { id } of LEVEL_CLASSES) {
		let scale = 0.02 + random() * 0.06;
		if (id === main) {
			scale = 0.55 + random() * 0.6;
		} else if (sides.has(id)) {
			scale = 0.15 + random() * 0.3;
		}
		const xp = Math.round(140_000 * scale);
		classXp[id] = xp;
		classSeconds[id] = Math.round(xp * (2.6 + random()));
		masteryRanks[id] = Math.min(5, Math.floor(scale * 5 + random()));
		weaponsOfClass(id)
			.slice(0, 5)
			.forEach((weapon, slot) => {
				const kills = Math.round(
					(xp / 14) * (1 / (slot + 1)) * (0.6 + random())
				);
				if (kills < 5) {
					return;
				}
				const counter = weaponMainCounter(weapon.id);
				const counts: Partial<Record<WeaponCounter, number>> = {
					crits: Math.round(kills * 0.15),
					giants: Math.round(kills / 18),
					kills,
				};
				const share = MAIN_SHARE[counter];
				if (share) {
					counts[counter] = Math.round(kills * share);
				}
				const known = weaponCounts[weapon.id] ?? {};
				weaponCounts[weapon.id] = { ...known, ...counts };
			});
	}
	return {
		classSeconds,
		classXp,
		displayName: name,
		masteryRanks,
		steamId: `765611980000${String(2000 + index)}`,
		weaponCounts,
	};
}

function exampleBoardMerc(): LevelBoardMerc {
	return {
		classSeconds: EXAMPLE_CLASS_SECONDS,
		classXp: EXAMPLE_CLASS_XP,
		displayName: EXAMPLE_MERC.displayName,
		masteryRanks: { engineer: 2, heavy: 1, medic: 4, soldier: 5, spy: 1 },
		steamId: EXAMPLE_MERC.steamId,
		weaponCounts: EXAMPLE_WEAPONS,
	};
}

const BOARD_MERCS: LevelBoardMerc[] = [
	...BOARD_NAMES.map(boardMerc),
	exampleBoardMerc(),
];

function boards(searchParams: URLSearchParams): MockAnswer | null {
	const scope = searchParams.get("scope");
	if (!isLevelBoardScope(scope)) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const entries = levelBoard(
		scope,
		{
			classId: searchParams.get("class") ?? undefined,
			weaponId: searchParams.get("weapon") ?? undefined,
		},
		mode === "empty"
			? []
			: BOARD_MERCS.filter((merc) =>
					mockInRegion(merc.steamId, searchParams.get("region"))
				)
	);
	return entries
		? ok({ entries, scope })
		: refuse("Unknown class or weapon", 400);
}

export function handleMockLevels(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname, searchParams } = new URL(request.url);
	if (pathname === "/api/renown/leaderboards") {
		return boards(searchParams);
	}
	if (!pathname.startsWith("/api/renown/levels")) {
		return null;
	}
	if (mode === "closed" || request.method !== "GET") {
		return refuse("Not in the mock API", 404);
	}
	const player = pathname.match(PLAYER_PATH);
	if (player) {
		const steamId = decodeURIComponent(player[1] ?? "");
		return ok(buildLevelsAnswer(exampleInput(steamId)));
	}
	if (pathname !== "/api/renown/levels") {
		return refuse("Not in the mock API", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	return ok(buildLevelsAnswer(exampleInput(EXAMPLE_MERC.steamId)));
}
