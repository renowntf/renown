import { describe, expect, test } from "bun:test";

import { check } from "./check";
import { columns, Ground } from "./ground";
import { hills, inside } from "./hills";
import { coreOf, MESAS, rocks } from "./mesas";
import { PLACES } from "./places";
import { CAMPS, HATCH, MEASURES, STARTS } from "./routes";
import { Sight } from "./sight";

const stones = hills();
const ground = new Ground(stones);
const boxes = columns(ground);
const [crossing] = MEASURES;

/**
 * The most of the open land in sight from M1, where Badlands' seven roads meet.
 * It is 12% with the mesas and 24% without. Any other measuring spot sees 9% to
 * 17%, so at 14% the crossing is an ordinary spot, with room to move a rock a
 * little but not to drop a few of them.
 */
const MOST = 0.14;

describe("the mesas of Badlands", () => {
	test("they hide most of the map from the crossing", () => {
		expect(crossing?.label).toBe("M1");
		const at = crossing?.at ?? HATCH;
		expect(new Sight(boxes, MESAS).from(at)).toBeLessThan(MOST);
		expect(new Sight(boxes, []).from(at)).toBeGreaterThan(MOST);
	});

	test("roads, rails, houses and the robots' path stay free", () => {
		expect(check(stones).wrong).toEqual([]);
	});

	test("nobody starts, camps or is measured inside one", () => {
		const spots = [...PLACES, ...CAMPS, ...STARTS, ...MEASURES];
		for (const { key, ring } of MESAS) {
			const held = spots.filter(({ at }) => inside(...at, ring));
			expect([key, held]).toEqual([key, []]);
		}
	});

	test("every foot is a ring TF2 can make a solid of", () => {
		for (const { key, ring } of MESAS) {
			const turns = ring.map((b, row) => {
				const a = ring.at(row - 1) ?? b;
				const c = ring[(row + 1) % ring.length] ?? b;
				return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
			});
			expect([key, Math.min(...turns) > 0]).toEqual([key, true]);
		}
	});

	test("the sky inside never shows through the rock", () => {
		for (const [row, mesa] of MESAS.entries()) {
			for (const solid of rocks().slice(row * 2, row * 2 + 2)) {
				const tops = solid.faces.flatMap(({ points }) => points);
				for (const [x, y] of tops) {
					expect(inside(x, y, coreOf(mesa))).toBe(false);
				}
			}
		}
	});
});
