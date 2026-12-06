import { describe, expect, test } from "bun:test";

import { columnKey, FILL_ORDER, lineupColumns } from "./lineup-columns";
import type { LineupMerc, LineupOpenSlot } from "./lineup-types";

function merc(key: string, classId: string | null, you = false): LineupMerc {
	return { classId, displayName: key, key, you };
}

const OPEN: LineupOpenSlot = { key: "empty:1", note: "" };

describe("lineupColumns", () => {
	test("a merc with a class stands as that class and names it", () => {
		const [column] = lineupColumns([merc("ada", "medic", true)], [], 6);
		expect(column).toMatchObject({
			classId: "medic",
			kind: "merc",
			shape: "medic",
		});
	});

	test("a class in another spelling is still that class", () => {
		const [column] = lineupColumns([merc("ada", "Demo")], [], 6);
		expect(column).toMatchObject({ classId: "demoman", shape: "demoman" });
	});

	test("a solo merc with no class stands as a Soldier and names none", () => {
		const [column] = lineupColumns([merc("you", null, true)], [], 6);
		expect(column).toMatchObject({
			classId: null,
			kind: "merc",
			shape: "soldier",
		});
	});

	test("mercs with no class take the classes the squad lacks, in order", () => {
		const columns = lineupColumns(
			[
				merc("a", "soldier"),
				merc("b", null),
				merc("c", "medic"),
				merc("d", null),
				merc("e", "unknown-class"),
			],
			[],
			6
		);
		expect(
			columns.map((column) =>
				column.kind === "merc" ? [column.classId, column.shape] : null
			)
		).toEqual([
			["soldier", "soldier"],
			[null, "heavy"],
			["medic", "medic"],
			[null, "demoman"],
			[null, "engineer"],
		]);
	});

	test("with all nine classes present, a merc with none still stands", () => {
		const nine = FILL_ORDER.map((classId) => merc(classId, classId));
		const columns = lineupColumns([...nine, merc("x", null)], [], 10);
		expect(columns.at(-1)).toMatchObject({ classId: null, shape: "soldier" });
	});

	test("open slots follow the mercs, up to the lineup's places", () => {
		const columns = lineupColumns(
			[merc("a", "spy")],
			[OPEN, { key: "empty:2", note: "" }],
			2
		);
		expect(columns.map(columnKey)).toEqual(["a", "empty:1"]);
		expect(columns[1]?.kind).toBe("open");
	});

	test("mercs past the lineup's places are left out", () => {
		const columns = lineupColumns(
			[merc("a", "spy"), merc("b", "pyro"), merc("c", null)],
			[OPEN],
			2
		);
		expect(columns.map(columnKey)).toEqual(["a", "b"]);
	});
});
