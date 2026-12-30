import { describe, expect, test } from "bun:test";

import {
	checkGauntletPopfile,
	gauntletTemplate,
	isPlayerMissionServerName,
	movePlayerMission,
	newPlayerMission,
	newPlayerMissionSquad,
	PLAYER_MISSION_LIMITS,
	PLAYER_MISSION_MAPS,
	PLAYER_MISSION_ROBOTS,
	PLAYER_MISSION_TANK,
	type PlayerMission,
	type PopKv,
	parsePopKv,
	playerMissionEntrances,
	playerMissionMissing,
	playerMissionPopfileName,
	playerMissionRobotsOf,
	playerMissionRoutes,
	playerMissionServerName,
	playerMissionTotals,
	playerMissionWaveBar,
	popfileComment,
	readPlayerMission,
	renderPlayerMissionPopfile,
	renderPlayerMissionServerPopfile,
	splitWaveCurrency,
} from "../src/index";

function mission(change: Partial<PlayerMission> = {}): PlayerMission {
	return { ...newPlayerMission(), title: "Two Cities Again", ...change };
}

function popfile(made: PlayerMission): string {
	const text = renderPlayerMissionPopfile(made, { maker: "Example Gray" });
	if (text === null) {
		throw new Error("the mission is not finished");
	}
	return text;
}

function problems(made: PlayerMission): string[] {
	const routes = playerMissionRoutes(made.map);
	return routes ? checkGauntletPopfile(popfile(made), routes) : ["no routes"];
}

const blocks = (kv: PopKv, key: string): PopKv[] =>
	kv.flatMap(([name, value]) =>
		name === key && Array.isArray(value) ? [value] : []
	);
const values = (kv: PopKv, key: string) =>
	kv.flatMap(([name, value]) => (name === key ? [value] : []));

describe("the robots of the Mission workshop", () => {
	test("each one has a template TF2 knows, of its own class", () => {
		for (const entry of PLAYER_MISSION_ROBOTS) {
			if (entry.id === PLAYER_MISSION_TANK) {
				expect(entry.classId).toBeNull();
				continue;
			}
			expect(entry.classId, entry.id).not.toBeNull();
			const className = entry.template.startsWith("@")
				? entry.template.slice(1)
				: gauntletTemplate(entry.template)?.className;
			expect(className?.toLowerCase().replace("weapons", ""), entry.id).toBe(
				entry.classId as string
			);
		}
	});

	test("no template stands behind two robots", () => {
		const templates = PLAYER_MISSION_ROBOTS.map((entry) => entry.template);
		expect(new Set(templates).size).toBe(templates.length);
	});

	test("a robot called Giant is one, and is listed as one", () => {
		for (const entry of PLAYER_MISSION_ROBOTS) {
			if (entry.name.startsWith("Giant ")) {
				expect(entry.giant, entry.id).toBe(true);
				expect(playerMissionRobotsOf(entry.classId, true)).toContain(entry);
			}
		}
	});
});

describe("the popfile", () => {
	test("reads back clean on every map with every robot", () => {
		for (const { id: map } of PLAYER_MISSION_MAPS) {
			for (const robot of PLAYER_MISSION_ROBOTS) {
				for (const where of [
					null,
					...playerMissionEntrances(map, robot.id).map(({ id }) => id),
				]) {
					const squad = { ...newPlayerMissionSquad(robot.id), where };
					const made = mission({
						map,
						waves: [{ currency: 700, squads: [squad] }],
					});
					expect(readPlayerMission(made)).toEqual({ value: made });
					expect(problems(made), `${map} ${robot.id} ${where}`).toEqual([]);
				}
			}
		}
	});

	test("says what the maker set", () => {
		const made = mission({
			startingCurrency: 650,
			waves: [
				{
					currency: 501,
					squads: [
						{
							...newPlayerMissionSquad("scout"),
							atOnce: 8,
							batch: 4,
							count: 20,
							gap: 7,
							skill: "hard",
							wait: 3,
						},
						{ ...newPlayerMissionSquad("giant-heavy"), afterLast: true },
						{
							...newPlayerMissionSquad(PLAYER_MISSION_TANK),
							tankHealth: 12_500,
						},
					],
				},
				{ currency: 0, squads: [newPlayerMissionSquad("spy")] },
			],
		});
		const [schedule] = blocks(parsePopKv(popfile(made)), "WaveSchedule");
		expect(values(schedule as PopKv, "StartingCurrency")).toEqual(["650"]);
		const waves = blocks(schedule as PopKv, "Wave");
		expect(waves).toHaveLength(2);
		const [scouts, heavy, tank] = blocks(waves[0] as PopKv, "WaveSpawn");
		expect(scouts).toEqual(
			expect.arrayContaining([
				["TotalCount", "20"],
				["MaxActive", "8"],
				["SpawnCount", "4"],
				["WaitBeforeStarting", "3"],
				["WaitBetweenSpawns", "7"],
				[
					"TFBot",
					[
						["Class", "Scout"],
						["Skill", "Hard"],
					],
				],
			])
		);
		expect(values(heavy as PopKv, "WaitForAllDead")).toEqual(
			values(scouts as PopKv, "Name")
		);
		expect(values(heavy as PopKv, "TFBot")).toEqual([
			[["Template", "T_TFBot_Giant_Heavyweapons"]],
		]);
		const [body] = blocks(tank as PopKv, "Tank");
		expect(values(body as PopKv, "Health")).toEqual(["12500"]);
		const credits = blocks(waves[0] as PopKv, "WaveSpawn").flatMap((spawn) =>
			values(spawn, "TotalCurrency").map(Number)
		);
		expect(credits.reduce((sum, value) => sum + value, 0)).toBe(501);
	});

	test("Tanks come together when the squad has more than one at once", () => {
		const tanks = { ...newPlayerMissionSquad(PLAYER_MISSION_TANK), count: 3 };
		const activeOf = (atOnce: number) =>
			popfile(
				mission({ waves: [{ currency: 100, squads: [{ ...tanks, atOnce }] }] })
			).match(/MaxActive\s+"?(\d+)/)?.[1];
		expect([1, 2, 4].map(activeOf)).toEqual(["1", "2", "3"]);
	});

	test("the first squad waits for nobody", () => {
		const made = mission({
			waves: [
				{
					currency: 100,
					squads: [{ ...newPlayerMissionSquad("pyro"), afterLast: true }],
				},
			],
		});
		expect(popfile(made)).not.toContain("WaitForAllDead");
		expect(problems(made)).toEqual([]);
	});

	test("a hostile name stays one comment line and adds nothing", () => {
		const title = 'x"\n}\nWave { "a" \u2028// #base "evil.pop" {';
		const maker = "me\r\n#base evil.pop\n}";
		const text = renderPlayerMissionPopfile(mission({ title }), { maker });
		const plain = popfile(mission());
		expect(text?.split("\n").slice(2)).toEqual(plain.split("\n").slice(2));
		expect(parsePopKv(text ?? "")).toEqual(parsePopKv(plain));
		expect(text?.split("\n")[0]).toStartWith("// ");
		expect(popfileComment(title)).not.toMatch(/["{}\n\u2028]/);
	});

	test("a link that is not an id is left out", () => {
		const text = renderPlayerMissionPopfile(mission(), {
			link: "x\nWave",
			maker: "a",
		});
		expect(text).not.toContain("Wave\n{\n\tx");
		expect(text?.split("\n")[1]).toBe(
			"// Made in the Mission workshop on renown.tf/workshop"
		);
	});

	test("an unfinished mission has none", () => {
		expect(
			renderPlayerMissionPopfile(mission({ title: "" }), { maker: "a" })
		).toBeNull();
		expect(
			renderPlayerMissionPopfile(mission({ waves: [] }), { maker: "a" })
		).toBeNull();
	});

	test("the file is named after its map, in safe letters", () => {
		expect(playerMissionPopfileName(mission(), "abc")).toBe(
			"mvm_decoy_two_cities_again"
		);
		expect(
			playerMissionPopfileName(mission({ title: "../../Ünsafe" }), "abc")
		).toBe("mvm_decoy_unsafe");
		expect(playerMissionPopfileName(mission({ title: "任务" }), "abc")).toBe(
			"mvm_decoy_abc"
		);
	});

	test.each([
		["Décoy à la carte", "mvm_decoy_decoy_a_la_carte"],
		["Müll & Größe", "mvm_decoy_mull_grosse"],
		["Łódź Ørsted", "mvm_decoy_lodz_orsted"],
	])("the file of %s keeps its letters together", (title, name) => {
		expect(playerMissionPopfileName(mission({ title }), "abc")).toBe(name);
	});

	test("the file never has the name of one of TF2's own missions", () => {
		const named = (title: string) =>
			playerMissionPopfileName(mission({ title }), "abc");
		expect(named("Advanced")).toBe("mvm_decoy_advanced_abc");
		expect(named("Expert1")).toBe("mvm_decoy_expert1_abc");
		expect(named("Advanced Decoy")).toBe("mvm_decoy_advanced_decoy");
	});
});

describe("the file a Renown server gets", () => {
	const ID = "abcdefghij12";

	test("is the same schedule, with nothing its maker typed", () => {
		const made = mission({ description: "Example words" });
		const text = renderPlayerMissionServerPopfile(made, ID) ?? "";
		const [first, ...rest] = text.split("\n");
		expect(first).toBe(
			`// renown-workshop v1 ${ID} ${made.map} ${made.waves.length}`
		);
		expect(text).not.toContain(made.title);
		expect(text).not.toContain("Example");
		expect(rest.join("\n")).not.toContain("//");
		expect(parsePopKv(text)).toEqual(parsePopKv(popfile(made)));
	});

	test("there is none for an unfinished mission or a wrong id", () => {
		expect(
			renderPlayerMissionServerPopfile(mission({ waves: [] }), ID)
		).toBeNull();
		expect(renderPlayerMissionServerPopfile(mission(), "a b")).toBeNull();
	});

	test("its name there is told from every other mission", () => {
		const name = playerMissionServerName("mvm_decoy", ID);
		expect(name).toBe(`mvm_decoy_workshop_${ID}`);
		expect(isPlayerMissionServerName(name)).toBe(true);
		for (const other of ["mvm_decoy", "mvm_decoy_advanced1", "", null]) {
			expect(isPlayerMissionServerName(other)).toBe(false);
		}
	});
});

describe("money", () => {
	test("a wave's credits are split without losing one", () => {
		for (const currency of [0, 1, 7, 999, 5000]) {
			const split = splitWaveCurrency({
				currency,
				squads: ["scout", "giant-heavy", "spy", PLAYER_MISSION_TANK].map(
					newPlayerMissionSquad
				),
			});
			expect(split.reduce((sum, value) => sum + value, 0)).toBe(currency);
			expect(Math.min(...split)).toBeGreaterThanOrEqual(0);
		}
	});

	test("the totals count every wave and the starting credits", () => {
		const made = mission();
		expect(playerMissionTotals(made)).toEqual({ currency: 800, robots: 12 });
	});
});

describe("the wave bar", () => {
	test("shows each robot once with all of its squads", () => {
		const bar = playerMissionWaveBar({
			currency: 0,
			squads: ["scout", "giant-heavy", "scout"].map(newPlayerMissionSquad),
		});
		expect(bar.map(({ count, robot }) => [robot.id, count])).toEqual([
			["scout", 24],
			["giant-heavy", 1],
		]);
	});
});

describe("reading a mission", () => {
	const squad = newPlayerMissionSquad("scout");
	const withSquad = (change: object) =>
		mission({
			waves: [{ currency: 0, squads: [{ ...squad, ...change }] }],
		});

	test.each([
		["not an object", "mission"],
		["a field nobody knows", { ...mission(), popfile: "WaveSchedule {}" }],
		["a map we do not write for", mission({ map: "mvm_mannhattan" })],
		["a map that is a path", mission({ map: "../cfg/server" })],
		["a long name", mission({ title: "a".repeat(49) })],
		["a long description", mission({ description: "a".repeat(301) })],
		["credits below zero", mission({ startingCurrency: -1 })],
		["half a credit", mission({ startingCurrency: 0.5 })],
		[
			"too many waves",
			mission({
				waves: Array.from({ length: PLAYER_MISSION_LIMITS.waves + 1 }, () => ({
					currency: 0,
					squads: [],
				})),
			}),
		],
		[
			"too many squads",
			mission({
				waves: [
					{
						currency: 0,
						squads: Array.from(
							{ length: PLAYER_MISSION_LIMITS.squads + 1 },
							() => squad
						),
					},
				],
			}),
		],
		["a template by name", withSquad({ robot: "T_TFBot_Giant_Soldier" })],
		["a text for a number", withSquad({ count: '5\n}"' })],
		["too many robots", withSquad({ count: 101 })],
		["more at once than TF2 has room for", withSquad({ atOnce: 23 })],
		["a batch over the cap", withSquad({ atOnce: 2, batch: 3 })],
		["an entrance the map lacks", withSquad({ where: "spawnbot_lower" })],
		["health for a Scout", withSquad({ tankHealth: 5000 })],
		["an unknown skill", withSquad({ skill: "god" })],
		["a squad field nobody knows", withSquad({ template: "x" })],
	])("refuses %s", (_, value) => {
		expect(readPlayerMission(value)).toHaveProperty("problem");
	});

	test("cleans the two texts", () => {
		const read = readPlayerMission(
			mission({
				description: "one\r\n\n\n\ntwo\u0007 ",
				title: "  Big\n Rock ",
			})
		);
		expect(read).toMatchObject({
			value: { description: "one\n\ntwo", title: "Big Rock" },
		});
	});

	test("an unfinished draft reads, and says what is missing", () => {
		const draft = mission({ title: "", waves: [{ currency: 0, squads: [] }] });
		expect(readPlayerMission(draft)).toEqual({ value: draft });
		expect(playerMissionMissing(draft)).toHaveLength(2);
		expect(playerMissionMissing(mission())).toEqual([]);
	});

	test("a name of spaces is missing on the page as in the API", () => {
		for (const title of ["    ", " a  b ".slice(0, 4)]) {
			const read = readPlayerMission(mission({ title }));
			const saved = "value" in read ? read.value : mission();
			expect(playerMissionMissing(mission({ title }))).toEqual(
				playerMissionMissing(saved)
			);
		}
		expect(playerMissionMissing(mission({ title: "    " }))).toHaveLength(1);
	});

	test("another map keeps only the entrances it has", () => {
		const left = withSquad({ where: "spawnbot_left" });
		const at = (map: string) =>
			movePlayerMission(left, map).waves[0]?.squads[0]?.where;
		expect(at("mvm_mannworks")).toBe("spawnbot_left");
		expect(at("mvm_bigrock")).toBeNull();
	});
});
