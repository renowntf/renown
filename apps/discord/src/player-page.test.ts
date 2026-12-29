import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { BOARDS, COMMANDS, isPublicCommand } from "./commands";

// The player guide's Discord page (docs.renown.tf/docs/discord-bot) names
// every command the bot registers, and no other, with who sees its answer.
// Add, drop or change a command and this fails until the page says so too.

const PAGE = readFileSync(
	join(import.meta.dir, "../../fumadocs/content/docs/discord-bot.mdx"),
	"utf8"
);
const LINE_END = /\r?\n/;
const COMMAND = /`\/([a-z]+)`/g;
const COMMAND_COUNT = /\["Commands", "(\d+)"\]/;

/** The rows of the page's command table: | `/name` | what | who sees it | */
const ROWS = PAGE.split(LINE_END)
	.filter((line) => line.startsWith("| `/"))
	.map((line) => {
		const [names = "", shows = "", who = ""] = line
			.split("|")
			.slice(1)
			.map((cell) => cell.trim());
		return {
			names: [...names.matchAll(COMMAND)].map((match) => match[1] ?? ""),
			shows,
			who,
		};
	});

describe("the player guide's Discord page", () => {
	test("lists every registered command once, and no other", () => {
		expect(ROWS.flatMap((row) => row.names).toSorted()).toEqual(
			COMMANDS.map((entry) => entry.name).toSorted()
		);
	});

	test("says who sees each answer, as the bot does it", () => {
		for (const row of ROWS) {
			for (const name of row.names) {
				expect(`${name}: ${row.who}`).toBe(
					`${name}: ${isPublicCommand(name) ? "Everyone in the channel" : "Only you"}`
				);
			}
		}
	});

	test("counts the commands right", () => {
		expect(COMMAND_COUNT.exec(PAGE)?.[1]).toBe(String(COMMANDS.length));
	});

	test("names every board of /leaderboard", () => {
		const shows =
			ROWS.find((row) => row.names.includes("leaderboard"))?.shows ?? "";
		for (const board of BOARDS) {
			expect(shows).toContain(board.label);
		}
	});
});
