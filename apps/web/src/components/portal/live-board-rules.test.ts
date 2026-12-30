import { beforeAll, describe, expect, test } from "bun:test";
import type { LiveMatchPlayer } from "@renown/game-data";

import type * as RulesModule from "./live-board-rules";

// The live board's title: the mission and its map, each named once. And your
// place by damage among the mercs who play.

let boardTitle: typeof RulesModule.boardTitle;
let damageRank: typeof RulesModule.damageRank;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ boardTitle, damageRank } = await import("./live-board-rules"));
}, 30_000);

describe("the live board's title", () => {
	test("a mission is the title, and its map a fact under it", () => {
		expect(boardTitle("Disintegration", "Decoy")).toEqual({
			onMap: "Decoy",
			title: "Disintegration",
		});
	});

	test("a mode without missions names its map once", () => {
		expect(boardTitle("", "Mannworks")).toEqual({
			onMap: null,
			title: "Mannworks",
		});
		expect(boardTitle("Mannworks", "Mannworks")).toEqual({
			onMap: null,
			title: "Mannworks",
		});
	});
});

describe("your damage rank", () => {
	const merc = (damage: number, fields: Partial<LiveMatchPlayer> = {}) =>
		({
			alive: true,
			classId: "soldier",
			damage,
			isYou: false,
			team: "merc",
			...fields,
		}) as LiveMatchPlayer;

	test("counts the mercs with more damage, and equals share a place", () => {
		const you = merc(500, { isYou: true });
		expect(damageRank([merc(900), merc(500), you, merc(20)])).toEqual({
			of: 4,
			place: 2,
		});
	});

	test("leaves out who only watches or has no class yet", () => {
		const you = merc(500, { isYou: true });
		const watcher = merc(0, { alive: false, team: "spectator" });
		const choosing = merc(0, { alive: false, classId: null, team: "none" });
		expect(damageRank([you, merc(20), watcher, choosing])).toEqual({
			of: 2,
			place: 1,
		});
	});

	test("is not there before the first damage, or for a watcher", () => {
		expect(damageRank([merc(0), merc(0, { isYou: true })])).toBeNull();
		expect(damageRank([merc(900), merc(20)])).toBeNull();
	});
});
