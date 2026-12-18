import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PortalSnapshot } from "@renown/game-data";
import { BOOK_ROBOTS, HALLOWEEN_BOSSES } from "@renown/game-data";

import { robotsChapter } from "./collector-book-enemies";
import { robotFileNumber } from "./robot-file-numbers";

// A robot's file is numbered once. The Book counts on after the Halloween
// bosses, by kind; the mission card on the Contracts page once numbered the
// same file by its place in MVM_ROBOTS, so Captain Punch was No. 05 in the
// Book and No. 01 from the card.

const INDEX_NUMBER = /number:\s*index\s*\+\s*1/;

const GUEST = { missionContracts: [] } as unknown as PortalSnapshot;

describe("robot file numbers", () => {
	test("every robot has one number, counted on after the Halloween bosses", () => {
		const numbers = BOOK_ROBOTS.map((robot) => robotFileNumber(robot.id));
		const first = HALLOWEEN_BOSSES.length + 1;
		expect(new Set(numbers).size).toBe(BOOK_ROBOTS.length);
		expect([...numbers].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(
			BOOK_ROBOTS.map((_, index) => first + index)
		);
		expect(robotFileNumber("no-such-robot")).toBeNull();
	});

	test("the Book prints the same number on every robot", () => {
		const chapter = robotsChapter(GUEST, false, null);
		const robots = chapter.sets
			.flatMap((set) => set.items)
			.filter((item) => item.robot);
		expect(robots).toHaveLength(BOOK_ROBOTS.length);
		for (const item of robots) {
			expect(robotFileNumber(item.robot?.robot.id ?? "")).toBe(item.number);
			expect(item.robot?.number).toBe(item.number);
		}
	});

	test("the mission card opens a file with the Book's number", () => {
		const source = readFileSync(
			join(import.meta.dir, "contracts-view-robots.tsx"),
			"utf8"
		);
		expect(source).toContain("robotFileNumber(robotId)");
		expect(source).not.toMatch(INDEX_NUMBER);
	});
});
