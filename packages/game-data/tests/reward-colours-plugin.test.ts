import { expect, test } from "bun:test";

import { pluginSource } from "./plugin-source";

// A reward in chat wears its TF2 quality (tf2-colours.ts), never the green of
// a plain highlight ({value}). These lines name what a merc just got.
const REWARD_LINES: readonly [file: string, line: string][] = [
	["birthdays.inc", "TF2 birthday: you got {item}%s{reset}"],
	[
		"contract_rotation_news.inc",
		"Rotation clear: {value}%s{reset}, {item}%s{reset}",
	],
	[
		"contract_rotation_news.inc",
		"Class clear: {value}%s{reset}, {item}%s{reset}",
	],
	["smissmas.inc", "%N has unwrapped: {item}%s{reset}"],
	[
		"achievements.inc",
		"Collector level {value}%d{reset}, new title {title}%s{reset}",
	],
	["class_mastery.inc", "{value}%N{reset} is now an {title}%s{reset}"],
	["class_mastery.inc", "{value}%N{reset} is now a {title}%s{reset}"],
	["sync_payouts.inc", "{value}%N{reset} joined the {title}%s{reset}"],
	["spell_modifiers.inc", "Found {spell}%s{reset}: one cast"],
];

test("reward lines name the reward in its TF2 quality", () => {
	for (const [file, line] of REWARD_LINES) {
		expect(pluginSource(file)).toContain(line);
	}
});
