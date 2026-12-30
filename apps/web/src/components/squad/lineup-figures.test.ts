import { describe, expect, test } from "bun:test";
import type { TfLoadout } from "@renown/game-data";

import { lineupColumns } from "./lineup-columns";
import { stageFigures } from "./lineup-figures";
import { placeInRanks } from "./lineup-rows";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

const SOLDIER_HAT = { defindex: 1, slot: "head" };

/** A loadout with only the Soldier dressed, enough to see who wears it. */
const loadouts = new Map([
	[
		"76561198000000001",
		{ classes: { soldier: [SOLDIER_HAT] } } as unknown as TfLoadout,
	],
]);

function merc(
	key: string,
	classId: string | null,
	steamId: string | null = null
): LineupMerc {
	return { classId, displayName: key, key, steamId };
}

const OPEN: LineupOpenSlot = { key: "empty:1", note: "" };

function figuresOf(
	mercs: readonly LineupMerc[],
	options: { celebrate?: boolean; forwardKey?: string | null; hero?: number }
) {
	const columns = lineupColumns(mercs, [OPEN], 6);
	return stageFigures(columns, placeInRanks([columns.length], false), {
		celebrate: options.celebrate ?? false,
		forwardKey: options.forwardKey ?? null,
		heroScale: options.hero ?? 1,
		loadouts,
	});
}

describe("stageFigures", () => {
	test("a merc with no class stands as a model, never as nothing", () => {
		const figures = figuresOf([merc("you", null, "76561198000000001")], {
			forwardKey: "you",
			hero: 1.34,
		});
		expect(figures).toHaveLength(1);
		expect(figures[0]).toMatchObject({
			classId: "soldier",
			column: 0,
			forward: true,
			loadout: [SOLDIER_HAT],
			scale: 1.34,
		});
	});

	test("every merc stands, an open slot stands nobody", () => {
		const figures = figuresOf(
			[merc("a", "medic"), merc("b", null), merc("c", "heavy")],
			{}
		);
		expect(figures.map((figure) => [figure.column, figure.classId])).toEqual([
			[0, "medic"],
			[1, "soldier"],
			[2, "heavy"],
		]);
	});

	test("a merc wears the loadout of the class they stand as", () => {
		const [medic] = figuresOf([merc("a", "medic", "76561198000000001")], {});
		expect(medic?.loadout).toEqual([]);
	});

	test("only the merc in front plays proud on a won run", () => {
		const figures = figuresOf([merc("a", "spy"), merc("b", "pyro")], {
			celebrate: true,
			forwardKey: "b",
		});
		expect(figures.map((figure) => figure.pose)).toEqual(["idle", "proud"]);
		expect(figures.map((figure) => figure.scale)).toEqual([1, 1]);
	});

	test("a merc stands in the pose of their public look", () => {
		const columns = lineupColumns(
			[merc("a", "spy", "76561198000000001"), merc("b", "pyro")],
			[],
			6
		);
		const figures = stageFigures(
			columns,
			placeInRanks([columns.length], false),
			{
				celebrate: false,
				forwardKey: null,
				heroScale: 1,
				loadouts,
				looks: new Map([
					["76561198000000001", { pose: "pose-schadenfreude-animated" }],
				]),
			}
		);
		expect(figures.map((figure) => figure.poseId)).toEqual([
			"pose-schadenfreude-animated",
			undefined,
		]);
	});

	test("a place the rows have not measured stands nobody yet", () => {
		const columns = lineupColumns([merc("a", "spy")], [], 6);
		expect(
			stageFigures(columns, [], {
				celebrate: false,
				forwardKey: null,
				heroScale: 1,
				loadouts,
			})
		).toEqual([]);
	});
});
