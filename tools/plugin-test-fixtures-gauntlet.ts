// The Gauntlet's part of the plugin test's fixtures (plugin-test-fixtures.ts):
// game-data's perk catalog, 200 offer rolls, the run rules, the playlist ids
// and the stats, for scripting/renown/gauntlet_tests.inc to check the
// plugin's mirror against.

import {
	DEFAULT_STATS,
	encodeGauntletSeed,
	GAUNTLET_BOSS_EVERY,
	GAUNTLET_BOSS_XP,
	GAUNTLET_PERKS,
	GAUNTLET_PICK_SECONDS,
	GAUNTLET_SPARE_PARTS,
	GAUNTLET_WAVE_XP,
	type GauntletBuild,
	gauntletRunXp,
	gauntletStars,
	generateGauntletMission,
	PLAYLIST_ID_ORDER,
	renderGauntletPopfile,
	rollGauntletOffer,
	TF_CLASS_IDS,
} from "../packages/game-data/src/index";

/** The perks a server without tf2attributes cannot run (gauntlet_effects.inc). */
const ATTRIBUTE_ONLY = ["quick_hands", "rapid_fire", "deep_pockets", "overheal"];
export const GAUNTLET_ROLL_CASES = 200;

/** One generated mission for mvm_decoy, the map --live gauntlet runs on. */
export function gauntletTestMission(): string {
	const mission = generateGauntletMission(
		encodeGauntletSeed(4, 2, 987_654),
		"mvm_decoy"
	);
	if (!mission) {
		throw new Error("no generated Gauntlet mission for mvm_decoy");
	}
	return renderGauntletPopfile(mission);
}

interface RollCase {
	account: number;
	boss: boolean;
	classId: string | null;
	exclude: readonly string[];
	offers: readonly string[];
	owned: GauntletBuild;
	runId: string;
	wave: number;
}

/** A fixed stream of numbers (an LCG), so the cases are the same every run. */
function caseStream(seed: number): (count: number) => number {
	let state = seed >>> 0;
	return (count) => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return (state >>> 8) % count;
	};
}

/**
 * Rolls across every rule: waves around the quality steps (3/4, 7/8),
 * account ids over 2^31, builds with perks at their max, every class and
 * none, boss waves on and off, and the server without tf2attributes.
 */
function rollCases(): RollCase[] {
	const next = caseStream(0x5eed_6a17);
	const runIds = ["srv1:run42", "mvm_decoy-1733100000", "mvm_coaltown-1764633600", "a", "mvm_mannworks_advanced-2147483647"];
	const waves = [1, 2, 3, 4, 5, 7, 8, 9, 10, 12, 15, 20, 31, 64, 200];
	const accounts = [0, 1, 123_456_789, 2_147_483_647, 3_000_000_000, 4_294_967_295, 76_561_198];
	const cases: RollCase[] = [];
	for (let index = 0; index < GAUNTLET_ROLL_CASES; index++) {
		const owned: Record<string, number> = {};
		const builds = next(4);
		for (const perk of GAUNTLET_PERKS) {
			// None, a few, or most perks held; some at their max.
			const chance = [0, 3, 6, 9][builds] ?? 0;
			if (next(10) < chance) {
				owned[perk.id] = 1 + next(perk.maxLevel);
			}
		}
		const classPick = next(TF_CLASS_IDS.length + 1);
		const classId = classPick === TF_CLASS_IDS.length ? null : (TF_CLASS_IDS[classPick] ?? null);
		const wave = waves[next(waves.length)] ?? 1;
		const boss = next(3) === 0 || wave % GAUNTLET_BOSS_EVERY === 0;
		const exclude = next(2) === 0 ? ATTRIBUTE_ONLY : [];
		const runId = runIds[next(runIds.length)] ?? "a";
		const account = accounts[next(accounts.length)] ?? 0;
		cases.push({
			account,
			boss,
			classId,
			exclude,
			offers: rollGauntletOffer(runId, wave, account, owned, classId, { bossCleared: boss, exclude }),
			owned,
			runId,
			wave,
		});
	}
	return cases;
}

/** The Gauntlet sections, each line already indented one level. */
export function gauntletFixtureLines(kvString: (value: string) => string): string[] {
	const lines = ['\t"gauntlet_perks"', "\t{"];
	GAUNTLET_PERKS.forEach((perk, index) => {
		lines.push(
			`\t\t"${index}"`,
			"\t\t{",
			`\t\t\t"id"\t${kvString(perk.id)}`,
			`\t\t\t"name"\t${kvString(perk.name)}`,
			`\t\t\t"quality"\t${kvString(perk.quality)}`,
			`\t\t\t"max"\t"${perk.maxLevel}"`,
			`\t\t\t"classes"\t${kvString((perk.classes ?? []).join(","))}`,
			`\t\t\t"icon"\t${kvString(perk.icon)}`,
			`\t\t\t"lines"\t${kvString(perk.lines.map((line) => `${line.kind}:${line.text}`).join("|"))}`,
			`\t\t\t"numbers"\t${kvString(perk.numbers.join(","))}`,
			"\t\t}"
		);
	});
	lines.push("\t}", '\t"gauntlet_rolls"', "\t{");
	rollCases().forEach((entry, index) => {
		lines.push(
			`\t\t"${index}"`,
			"\t\t{",
			`\t\t\t"run"\t${kvString(entry.runId)}`,
			`\t\t\t"wave"\t"${entry.wave}"`,
			// A signed cell, as GetSteamAccountID gives it.
			`\t\t\t"account"\t"${entry.account | 0}"`,
			`\t\t\t"owned"\t${kvString(
				Object.entries(entry.owned)
					.map(([id, level]) => `${id}:${level}`)
					.join(",")
			)}`,
			`\t\t\t"class"\t${kvString(entry.classId ?? "")}`,
			`\t\t\t"boss"\t"${entry.boss ? 1 : 0}"`,
			`\t\t\t"exclude"\t${kvString(entry.exclude.join(","))}`,
			`\t\t\t"offers"\t${kvString(entry.offers.join(","))}`,
			"\t\t}"
		);
	});
	lines.push(
		"\t}",
		'\t"gauntlet_rules"',
		"\t{",
		`\t\t"spare_parts"\t"${GAUNTLET_SPARE_PARTS}"`,
		`\t\t"pick_seconds"\t"${GAUNTLET_PICK_SECONDS}"`,
		`\t\t"boss_every"\t"${GAUNTLET_BOSS_EVERY}"`,
		`\t\t"wave_xp"\t"${GAUNTLET_WAVE_XP}"`,
		`\t\t"boss_xp"\t"${GAUNTLET_BOSS_XP}"`,
		'\t\t"depths"',
		"\t\t{"
	);
	for (let waves = 0; waves <= 40; waves++) {
		lines.push(`\t\t\t"${waves}"\t"${gauntletStars(waves)},${gauntletRunXp(waves)}"`);
	}
	lines.push("\t\t}", "\t}", '\t"playlists"', "\t{");
	PLAYLIST_ID_ORDER.forEach((id, index) => {
		lines.push(`\t\t"${index}"\t${kvString(id)}`);
	});
	lines.push("\t}", '\t"stats"', "\t{");
	Object.keys(DEFAULT_STATS)
		.sort()
		.forEach((key, index) => {
			lines.push(`\t\t"${index}"\t${kvString(key)}`);
		});
	lines.push("\t}");
	return lines;
}
