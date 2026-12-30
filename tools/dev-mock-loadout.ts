// The merc's real TF2 loadout in the mock API. EXAMPLE DATA ONLY: the items
// each class wears here are a made-up set (tools/tf-loadout/starter-items.json,
// the items whose models are converted), for previews. The real answer comes
// from Engineering's API, read from the player's Steam backpack.
//
//   GET /api/renown/loadout/me                 the example merc (MOCK_SIGNED_IN=1)
//   GET /api/renown/loadout/player/:steamId    the same set, for a public profile
//
//   MOCK_LOADOUT=private   a private backpack: { private: true, classes: {} }
//                          (the last run is still there: the plugin has it)
//   MOCK_LOADOUT=closed    answer 404, as an API from before loadouts does
//   MOCK_LAST_RUN=none     no `lastRun` in the answer
//   MOCK_UNUSUAL=1         every class wears an Unusual hat, each its own effect
//
// The answer is the TfLoadout of packages/game-data/src/tf-loadout.ts, plus
// the proposed `lastRun` below.
//
// ---------- PROPOSED for Engineering: the last run's Upgrade Station buys ----------
//
// Next to the loadout, in both routes, the plugin's record of what the merc
// bought at the MvM Upgrade Station in their last run, per class:
//
//   {
//     "classes": { ... }, "fetchedAt": "...", "private": false,
//     "source": "steam",               // optional: "game" when the plugin, not
//                                      // Steam, supplied the loadout
//     "lastRun": {
//       "spy": {
//         "at": "2026-11-28T21:14:00Z",          // when the run ended, ISO
//         "mission": "Mannworks (Advanced)",      // optional, a display name
//         "weapons": {                            // by TF2 LOADOUT POSITION:
//           "secondary": [                        //   Spy's revolver is "secondary",
//             { "id": "damage bonus", "level": 2 },   // sapper "building",
//             { "id": "faster reload rate", "level": 1 }
//           ],
//           "building": [{ "id": "robo sapper", "level": 3 }],
//           "melee": [{ "id": "armor piercing", "level": 4 }]
//         },
//         "player": [                             // upgrades on the merc
//           { "id": "dmg taken from bullets reduced", "level": 2 },
//           { "id": "move speed bonus", "level": 3 }
//         ]
//       }
//     }
//   }
//
// - "id" is TF2's attribute name, exactly as in scripts/items/mvm_upgrades.txt
//   ("damage bonus", "fire rate bonus", "health regen"); "level" is how many
//   times it was bought (1 or more), as the station's pips count it. It may
//   pass TF2's own cap when Renown tokens raised the limit.
// - Weapon keys are TF2 loadout positions: primary, secondary, melee, pda,
//   pda2, building. Engineer's building upgrades go under "pda". (For Spy the
//   site also reads in-game weapon slots, primary = revolver and secondary =
//   sapper, when "building" is absent, but positions are preferred.)
// - Canteen charges are not listed. Unknown ids are shown by name with a
//   plain icon; malformed entries are dropped; classes with no run are left out.
// - A private backpack still sends `lastRun`.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type {
	TfClassLoadout,
	TfLoadout,
	TfPosition,
} from "../packages/game-data/src/tf-loadout";
import { dressSheensOfClasses } from "../packages/game-data/src/weapon-sheens";
import { type MockAnswer, ok, refuse } from "./dev-mock/answer";
import { HOUR, MINUTE } from "./dev-mock/time";
import { me } from "./dev-mock-cosmetics-looks";

const mode = process.env.MOCK_LOADOUT ?? "open";
const lastRunMode = process.env.MOCK_LAST_RUN ?? "open";
const unusualHats = process.env.MOCK_UNUSUAL === "1";

type MockBuy = { id: string; level: number };
type MockClassRun = {
	at: string;
	mission?: string;
	player: MockBuy[];
	weapons: Partial<Record<string, MockBuy[]>>;
};

const hoursAgo = (hours: number) =>
	new Date(Date.now() - hours * HOUR).toISOString();

/**
 * EXAMPLE DATA ONLY: made-up last runs, for previews. Pyro, Sniper and Scout
 * have no run, to show that state. Soldier's damage is past TF2's cap of 4,
 * as Renown tokens allow.
 */
function exampleLastRun(): Record<string, MockClassRun> {
	return {
		demoman: {
			at: hoursAgo(30),
			mission: "Mannhattan (Advanced)",
			player: [
				{ id: "dmg taken from blast reduced", level: 2 },
				{ id: "health regen", level: 2 },
			],
			weapons: {
				melee: [
					{ id: "melee attack rate bonus", level: 2 },
					{ id: "heal on kill", level: 2 },
				],
				primary: [{ id: "damage bonus", level: 3 }],
			},
		},
		engineer: {
			at: hoursAgo(5),
			mission: "Rottenburg (Advanced)",
			player: [
				{ id: "metal regen", level: 3 },
				{ id: "dmg taken from bullets reduced", level: 1 },
			],
			weapons: {
				melee: [{ id: "melee attack rate bonus", level: 1 }],
				pda: [
					{ id: "engy sentry fire rate increased", level: 3 },
					{ id: "engy building health bonus", level: 2 },
					{ id: "maxammo metal increased", level: 2 },
					{ id: "bidirectional teleport", level: 1 },
				],
				primary: [{ id: "clip size bonus upgrade", level: 2 }],
			},
		},
		heavy: {
			at: hoursAgo(52),
			mission: "Mannworks (Expert)",
			player: [
				{ id: "dmg taken from crit reduced", level: 3 },
				{ id: "move speed bonus", level: 1 },
			],
			weapons: {
				primary: [
					{ id: "damage bonus", level: 4 },
					{ id: "projectile penetration heavy", level: 3 },
					{ id: "generate rage on damage", level: 3 },
					{ id: "attack projectiles", level: 2 },
				],
				secondary: [{ id: "heal on kill", level: 1 }],
			},
		},
		medic: {
			at: hoursAgo(8),
			mission: "Decoy (Intermediate)",
			player: [{ id: "dmg taken from bullets reduced", level: 2 }],
			weapons: {
				primary: [{ id: "mad milk syringes", level: 1 }],
				secondary: [
					{ id: "healing mastery", level: 4 },
					{ id: "overheal expert", level: 3 },
					{ id: "ubercharge rate bonus", level: 2 },
					{ id: "canteen specialist", level: 3 },
				],
			},
		},
		soldier: {
			at: hoursAgo(2),
			mission: "Mannworks (Advanced)",
			player: [
				{ id: "dmg taken from blast reduced", level: 2 },
				{ id: "health regen", level: 3 },
				{ id: "move speed bonus", level: 1 },
			],
			weapons: {
				primary: [
					{ id: "damage bonus", level: 5 },
					{ id: "fire rate bonus", level: 3 },
					{ id: "clip size bonus upgrade", level: 2 },
					{ id: "rocket specialist", level: 2 },
				],
				secondary: [{ id: "increase buff duration", level: 1 }],
			},
		},
		spy: {
			at: hoursAgo(26),
			mission: "Coal Town (Intermediate)",
			player: [
				{ id: "dmg taken from bullets reduced", level: 2 },
				{ id: "move speed bonus", level: 3 },
			],
			weapons: {
				building: [{ id: "robo sapper", level: 3 }],
				melee: [{ id: "armor piercing", level: 4 }],
				secondary: [
					{ id: "damage bonus", level: 2 },
					{ id: "faster reload rate", level: 1 },
				],
			},
		},
	};
}
const ROOT = join(import.meta.dir, "..");

const CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

/** Example touches, so the screen shows qualities, paints and killstreaks. */
const EXTRAS: Record<number, Partial<TfClassLoadout[number]>> = {
	// Team Captain, painted Team Spirit.
	378: { paint: 0xb8_38_3b, paintBlu: 0x58_85_a2 },
	// Strange Professional Killstreak Original, Hale's Own, with a part.
	513: {
		killstreak: 3,
		quality: 11,
		sheen: 2,
		strange: [
			{ count: 8500, type: 0 },
			{ count: 56, type: 39 },
		],
	},
	// Strange Minigun with a name of its own.
	15: { customName: "Sasha's Big Sister", quality: 11 },
	// Vintage Texas Ten Gallon.
	94: { quality: 3 },
	// Killstreak Huntsman.
	56: { killstreak: 1 },
	// Dead Cone, painted A Deep Commitment to Purple.
	435: { paint: 0x7d_40_71 },
	// Unusual Bounty Hat with Burning Flames.
	332: { effect: 13, quality: 5 },
	// Genuine Fancy Fedora, painted Australium Gold.
	55: { paint: 0xe7_b5_3b, quality: 1 },
	// Specialized Killstreak Backwoods Boomstick Shotgun (Factory New), an
	// older decorated weapon: its war paint comes from paintkits.json.
	15003: { killstreak: 2, quality: 15, sheen: 1, wear: 1 },
};

/** The most worn effects, one per class, for MOCK_UNUSUAL=1. */
const HAT_EFFECTS: Record<(typeof CLASSES)[number], number> = {
	// Scorching Flames, Burning Flames, Sunbeams.
	scout: 14,
	soldier: 13,
	pyro: 17,
	// Circling TF Logo, Stormy Storm, Orbiting Planets.
	demoman: 11,
	heavy: 29,
	engineer: 32,
	// Green Energy, Purple Energy, Smoking.
	medic: 9,
	sniper: 10,
	spy: 35,
};

/** Items left out of the example set: Tomislav's model is pitched up, and
 * the Killer Exclusive is a second hat on the example Soldier. */
const SKIP = new Set([424, 538]);

function exampleLoadout(): TfLoadout {
	const starter = JSON.parse(
		readFileSync(join(ROOT, "tools/tf-loadout/starter-items.json"), "utf8")
	) as Record<string, Record<string, number>>;
	const classes: TfLoadout["classes"] = {};
	for (const classId of CLASSES) {
		const catalog = JSON.parse(
			readFileSync(
				join(ROOT, `apps/web/public/assets/renown/tf/items-${classId}.json`),
				"utf8"
			)
		) as { items: Record<string, { s: string }> };
		const list: TfClassLoadout = [];
		const cosmetic: TfPosition[] = ["head", "misc", "misc2"];
		const defindexes = Object.values(starter[classId] ?? {});
		if (classId === "heavy") {
			defindexes.unshift(15);
		}
		if (classId === "engineer") {
			defindexes.unshift(15_003);
		}
		for (const defindex of defindexes) {
			const slot = catalog.items[String(defindex)]?.s;
			if (!slot || SKIP.has(defindex)) {
				continue;
			}
			const position =
				slot === "cosmetic" ? cosmetic.shift() : (slot as TfPosition);
			if (!position || list.some((item) => item.position === position)) {
				continue;
			}
			const unusual =
				unusualHats && position === "head"
					? { effect: HAT_EFFECTS[classId], quality: 5 }
					: {};
			list.push({
				defindex,
				position,
				quality: 6,
				...EXTRAS[defindex],
				...unusual,
			});
		}
		classes[classId] = list;
	}
	return {
		classes,
		fetchedAt: new Date(Date.now() - 6 * MINUTE).toISOString(),
		private: false,
	};
}

/** The loadout as others see it: the server puts the merc's Renown sheens on
 * (apps/server weapon-sheens-store.ts). */
function dressedLoadout(): TfLoadout {
	const loadout = exampleLoadout();
	const { equipped, weaponSheens } = me;
	return {
		...loadout,
		classes: dressSheensOfClasses(loadout.classes, {
			sheen: equipped.sheen,
			weaponSheens,
		}),
	};
}

/** Answers a loadout request, or null when the path is another one. */
export function handleMockLoadout(
	request: Request,
	signedIn: boolean
): MockAnswer | null {
	const { pathname } = new URL(request.url);
	if (!pathname.startsWith("/api/renown/loadout")) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not in the mock API", 404);
	}
	const isMe = pathname === "/api/renown/loadout/me";
	if (isMe && !signedIn) {
		return refuse("Authentication required", 401);
	}
	if (!(isMe || pathname.startsWith("/api/renown/loadout/player/"))) {
		return refuse("Not found", 404);
	}
	const lastRun = lastRunMode === "none" ? {} : { lastRun: exampleLastRun() };
	if (mode === "private") {
		const answer: TfLoadout = {
			classes: {},
			fetchedAt: new Date().toISOString(),
			private: true,
		};
		return ok({ ...answer, ...lastRun });
	}
	const loadout = isMe ? exampleLoadout() : dressedLoadout();
	return ok({ ...loadout, ...lastRun, source: "steam" });
}
