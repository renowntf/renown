// Staff commands of the plugin: each one that changes a match says who used it
// in SourceMod's log, and global chat asks for a staff gag first.

import { describe, expect, test } from "bun:test";

import { pluginSource } from "./plugin-source";

/** The body of one function: up to the closing brace in the first column. */
function bodyOf(file: string, name: string): string {
	const source = pluginSource(file);
	const start = source.search(
		new RegExp(`^(?:public Action|void) ${name}\\(`, "m")
	);
	if (start === -1) {
		throw new Error(`${name} not found in ${file}`);
	}
	// A one-line function closes on its own line.
	const line = source.slice(start, source.indexOf("\n", start));
	return line.endsWith("}")
		? line
		: source.slice(start, source.indexOf("\n}", start));
}

/** What each LogAction of a function says after the staff member's name. */
function logged(body: string): string[] {
	return [
		...body.matchAll(/LogAction\(client, -1, "\\"%L\\" ([^"]+)", client[,)]/g),
	].map((match) => match[1] ?? "");
}

const COMMANDS: readonly [file: string, name: string, lines: string[]][] = [
	["ui.inc", "CommandStartRun", ["started a Renown run"]],
	["ui.inc", "CommandSync", ["saved and synced all players"]],
	["ui.inc", "CommandReloadContracts", ["reloaded the contracts"]],
	["bosses_book.inc", "CommandRenownBoss", ["summoned the boss %s"]],
	["crew.inc", "CommandRenownCrewRelease", ["opened the held crew slots"]],
	["raid.inc", "CommandRenownRaid", ["called off the raid", "started a raid"]],
	[
		"escort_flow.inc",
		"CommandRenownEscort",
		["called off the escort", "sent the Civilian off", "started an escort"],
	],
	[
		"sidequest.inc",
		"Command_SqForce",
		["stopped the side quest", "started the side quest %s"],
	],
	["story.inc", "Command_RenownStory", ["stopped the story"]],
	// What `sm_renown_story start` runs.
	["story.inc", "StartRenownStory", ["started the story"]],
];

describe("staff commands in the plugin", () => {
	for (const [file, name, lines] of COMMANDS) {
		test(`${name} logs who used it`, () => {
			expect(logged(bodyOf(file, name))).toEqual(lines);
		});
	}

	test("no log line reads like a cheat, which would mark the run invalid", () => {
		const table = pluginSource("timer_invalid.inc").match(
			/char g_RenownCheatActions\[\]\[\]\[\]\s*=\s*\{([\s\S]*?)\n\};/
		)?.[1];
		const cheats = [...(table ?? "").matchAll(/\{ "([^"]+)",/g)].map(
			(match) => match[1] ?? ""
		);
		expect(cheats.length).toBeGreaterThan(0);
		for (const line of COMMANDS.flatMap(([, , lines]) => lines)) {
			expect(cheats.filter((cheat) => line.startsWith(cheat))).toEqual([]);
		}
	});

	test("a gagged merc's global line is refused before it is sent", () => {
		const body = bodyOf("global_chat.inc", "Command_RenownGlobalChat");
		const gag = body.indexOf("if (IsRenownGagged(client))");
		expect(gag).toBeGreaterThan(-1);
		expect(gag).toBeLessThan(body.indexOf("SendRenownGlobalChat("));
	});
});
