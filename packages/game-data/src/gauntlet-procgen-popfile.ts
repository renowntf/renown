// A generated Gauntlet mission (gauntlet-procgen.ts) as a TF2 popfile, and
// the reader that checks one: the API serves the text, the plugin writes it
// under tf/scripts/population/ and loads it with tf_mvm_popfile.
//
// The first line is the plugin's check that a file is a whole generated
// mission: "// renown-gauntlet v<version> <seed> <map> <waves>". The file ends
// with the WaveSchedule's closing brace.

import type {
	GauntletMission,
	GauntletOutput,
	GauntletSpawnSpec,
	GauntletSupportSpec,
} from "./gauntlet-procgen-types";
import { formatGauntletSeed, GAUNTLET_TIER_LABELS } from "./gauntlet-seed";

/** The popfile's name, without .pop: "<map>_gauntlet_<seed>". */
export function gauntletPopfileName(map: string, code: string): string {
	return `${map.toLowerCase()}_gauntlet_${code.toLowerCase()}`;
}

/** The first line of a generated popfile. */
export function gauntletPopfileHeader(mission: GauntletMission): string {
	return `// renown-gauntlet v${mission.version} ${mission.code} ${mission.map} ${mission.waves.length}`;
}

/** What a popfile needs of a mission. */
export type PopfileSchedule = Pick<
	GauntletMission,
	"routes" | "startingCurrency" | "support" | "waves"
>;

const quote = (value: string) => `"${value}"`;

class Writer {
	readonly lines: string[] = [];
	private depth = 0;

	line(text: string) {
		this.lines.push(`${"\t".repeat(this.depth)}${text}`);
	}

	key(key: string, value: string | number) {
		this.line(`${key} ${typeof value === "number" ? value : quote(value)}`);
	}

	open(name: string) {
		this.line(name);
		this.line("{");
		this.depth += 1;
	}

	close() {
		this.depth -= 1;
		this.line("}");
	}

	output(name: string, output: GauntletOutput | null | undefined) {
		if (!output) {
			return;
		}
		this.open(name);
		this.key("Target", output.target);
		this.key("Action", output.action);
		this.close();
	}
}

function writeSupport(
	out: Writer,
	mission: GauntletSupportSpec,
	waves: number
) {
	out.open("Mission");
	out.key("Objective", mission.objective);
	out.key("InitialCooldown", mission.initialCooldown);
	for (const where of mission.where) {
		out.key("Where", where);
	}
	out.key("BeginAtWave", mission.beginAtWave);
	out.key("RunForThisManyWaves", waves);
	out.key("CooldownTime", mission.cooldown);
	out.key("DesiredCount", mission.desiredCount);
	out.open("TFBot");
	out.key("Template", mission.template);
	out.close();
	out.close();
}

function writeSpawn(
	out: Writer,
	spawn: GauntletSpawnSpec,
	mission: PopfileSchedule
) {
	out.open("WaveSpawn");
	out.key("Name", spawn.name);
	if (spawn.where) {
		out.key("Where", spawn.where);
	}
	out.key("TotalCount", spawn.count);
	out.key("MaxActive", spawn.maxActive);
	out.key("SpawnCount", spawn.spawnCount);
	out.key("WaitBeforeStarting", spawn.waitBeforeStarting);
	out.key("WaitBetweenSpawns", spawn.waitBetweenSpawns);
	if (spawn.waitForAllDead) {
		out.key("WaitForAllDead", spawn.waitForAllDead);
	}
	out.key("TotalCurrency", spawn.currency);
	if (spawn.tank) {
		out.open("Tank");
		out.key("Health", spawn.health ?? 0);
		out.key("Speed", spawn.tank.speed);
		out.key("Name", "tankboss");
		out.key("StartingPathTrackNode", spawn.tank.path);
		out.output("OnKilledOutput", mission.routes.tankKilled);
		out.output("OnBombDroppedOutput", mission.routes.tankBombDropped);
		out.close();
	} else {
		out.open("TFBot");
		if (spawn.template.startsWith("@")) {
			out.key("Class", spawn.template.slice(1));
		} else {
			out.key("Template", spawn.template);
		}
		if (spawn.skill) {
			out.key("Skill", spawn.skill);
		}
		if (spawn.health) {
			out.key("Health", spawn.health);
		}
		out.close();
	}
	out.close();
}

/** The mission as popfile text. */
export function renderGauntletPopfile(mission: GauntletMission): string {
	return renderPopfile(
		[
			gauntletPopfileHeader(mission),
			`// Renown Gauntlet: seed ${formatGauntletSeed(mission.code)} on ${mission.map}, ${GAUNTLET_TIER_LABELS[mission.tier]}, ${mission.mercs} merc${mission.mercs === 1 ? "" : "s"}. Play it again with !seed ${formatGauntletSeed(mission.code)}.`,
		],
		mission
	);
}

/**
 * A wave schedule as popfile text, under its comment lines. The Gauntlet and
 * the Mission workshop (player-mission-popfile.ts) both write with it. Values
 * are quoted as they are, so callers pass only names from the game data and
 * numbers here, never a player's text.
 */
export function renderPopfile(
	comments: readonly string[],
	mission: PopfileSchedule
): string {
	const out = new Writer();
	for (const comment of comments) {
		out.line(comment);
	}
	out.line("#base robot_standard.pop");
	out.line("#base robot_giant.pop");
	out.line("");
	out.open("WaveSchedule");
	out.key("StartingCurrency", mission.startingCurrency);
	for (const [key, value] of mission.routes.settings) {
		out.key(key, value);
	}
	for (const support of mission.support) {
		writeSupport(out, support, mission.waves.length);
	}
	const outputs = mission.routes.waveOutputs;
	for (const wave of mission.waves) {
		out.open("Wave");
		out.output("InitWaveOutput", outputs.init);
		out.output("StartWaveOutput", outputs.start);
		out.output("DoneOutput", outputs.done);
		out.key("WaitWhenDone", 65);
		out.key("Checkpoint", "Yes");
		for (const spawn of wave.spawns) {
			writeSpawn(out, spawn, mission);
		}
		out.close();
	}
	out.close();
	return `${out.lines.join("\n")}\n`;
}
