import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
	CLASS_MASTERY,
	getPortalSnapshot,
	type PortalSnapshot,
	withContractProgress,
	withoutContractProgress,
	withReportedProgress,
} from "@renown/game-data";

import type { Folder } from "./contracker-folders";
import { nestLayout } from "./contracker-nest-layout";

// The ConTracker's folders are built from what Renown really posts: every
// test here reads the tree made from the site's own snapshot.

type Folders = typeof import("./contracker-folders");
let folders: Folders;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL ??= "http://localhost:8787";
	folders = await import("./contracker-folders");
}, 30_000);

const PUBLIC = join(import.meta.dir, "..", "..", "..", "public");
const DATE = new Date("2026-12-07T04:00:00Z");
const POSTED = { done: 1, total: 8 };

function visitor(): PortalSnapshot {
	return withReportedProgress(withoutContractProgress(getPortalSnapshot(DATE)));
}

/** A merc two ranks into Scout, three points into the third. */
function merc(): PortalSnapshot {
	return {
		...withReportedProgress(withContractProgress(getPortalSnapshot(DATE))),
		classMastery: { scout: { progress: 3, rank: 2 } },
	};
}

/** Every folder in the tree, with the path that leads to it. */
function walk(
	folder: Folder,
	path: readonly string[] = []
): { folder: Folder; path: readonly string[] }[] {
	return [
		{ folder, path },
		...folder.folders.flatMap((inner) => walk(inner, [...path, inner.name])),
	];
}

describe("the ConTracker's paths", () => {
	test("a path is written as the game writes it", () => {
		expect(folders.pathText([])).toBe(".\\root");
		expect(folders.pathText(["season_1", "offense"])).toBe(
			".\\root\\season_1\\offense"
		);
		expect(folders.pathText(folders.ORDERS_PATH)).toBe(".\\root\\orders");
	});

	test("the device opens on the root, not on today's orders", () => {
		expect(folders.HOME_PATH).toEqual([]);
		expect(folders.pathText(folders.HOME_PATH)).toBe(".\\root");
	});

	test("a deep path is cut to its last two folders where room is short", () => {
		expect(folders.shortPath(["classes", "scout"])).toBe(
			".\\root\\classes\\scout"
		);
		expect(folders.shortPath(["missions", "official", "coal_town"])).toBe(
			"..\\official\\coal_town"
		);
	});

	test("a folder is named in lower case with no spaces", () => {
		expect(folders.folderName("Area 52")).toBe("area_52");
		expect(folders.folderName("season-1")).toBe("season_1");
		expect(folders.folderName("  Coal Town! ")).toBe("coal_town");
	});
});

describe("the ConTracker's folders", () => {
	test("the root holds only folders, today's orders first", () => {
		const root = folders.folderTree(visitor(), false, POSTED);
		expect(root.contracts).toEqual([]);
		expect(root.folders[0]?.name).toBe("orders");
		expect(root.folders.map((folder) => folder.name)).toEqual(
			expect.arrayContaining(["orders", "classes", "missions"])
		);
		expect(folders.folderAt(root, folders.ORDERS_PATH)?.posted).toEqual(POSTED);
		expect(folders.folderAt(root, ["nowhere"])).toBeNull();
	});

	test("every season contract and every mission is filed exactly once", () => {
		const snapshot = visitor();
		const root = folders.folderTree(snapshot, false, POSTED);
		const ids = walk(root).flatMap(({ folder }) =>
			folder.contracts.map((contract) => contract.id)
		);
		expect(new Set(ids).size).toBe(ids.length);
		for (const contract of snapshot.seasonContracts) {
			expect(ids).toContain(contract.id);
		}
		for (const mission of snapshot.missionCatalog) {
			expect(ids).toContain(mission.id);
		}
		expect(folders.folderCount(root).total).toBe(ids.length + POSTED.total);
	});

	test("no folder is empty, and no screen holds more than fits on it", () => {
		const root = folders.folderTree(visitor(), false, POSTED);
		for (const { folder, path } of walk(root)) {
			const where = folders.pathText(path);
			expect([where, folders.folderCount(folder).total > 0]).toEqual([
				where,
				true,
			]);
			expect([where, folder.contracts.length <= 12]).toEqual([where, true]);
			expect([where, folder.folders.length <= 9]).toEqual([where, true]);
			const names = folder.folders.map((inner) => inner.name);
			expect([where, new Set(names).size]).toEqual([where, names.length]);
			// Each node has a name of its own under it.
			const labels = folder.contracts.map((contract) => contract.label);
			expect([where, new Set(labels).size]).toEqual([where, labels.length]);
			expect([where, labels.includes("")]).toEqual([where, false]);
		}
	});

	test("every node wears an icon that ships with the site", () => {
		const root = folders.folderTree(visitor(), false, POSTED);
		const icons = new Set(
			walk(root).flatMap(({ folder }) =>
				folder.contracts.map((contract) => contract.icon)
			)
		);
		expect(icons.size).toBeGreaterThan(3);
		for (const icon of icons) {
			expect([icon, existsSync(join(PUBLIC, icon))]).toEqual([icon, true]);
		}
	});

	test("a visitor sees no progress anywhere, and only rank I open", () => {
		const root = folders.folderTree(merc(), false, { done: 0, total: 8 });
		const all = walk(root).flatMap(({ folder }) => folder.contracts);
		expect(all.filter((contract) => contract.done)).toEqual([]);
		expect(all.filter((contract) => contract.progress > 0)).toEqual([]);
		const scout = folders.folderAt(root, ["classes", "scout"]);
		expect(scout?.contracts.map((contract) => contract.locked)).toEqual([
			false,
			true,
			true,
			true,
			true,
		]);
		expect(folders.folderCount(root).completed).toBe(0);
	});

	test("a class's ranks open one at a time", () => {
		const root = folders.folderTree(merc(), true, POSTED);
		const classes = folders.folderAt(root, ["classes"]);
		expect(classes?.folders.map((folder) => folder.name)).toEqual(
			CLASS_MASTERY.map((definition) => definition.id)
		);
		const scout = folders.folderAt(root, ["classes", "scout"]);
		expect(scout?.contracts.map((contract) => contract.done)).toEqual([
			true,
			true,
			false,
			false,
			false,
		]);
		expect(scout?.contracts.map((contract) => contract.locked)).toEqual([
			false,
			false,
			false,
			true,
			true,
		]);
		// Every rank not done counts as available, the locked ones too, so the
		// folder shows what is still inside it (3 here, not just the open one).
		expect(scout && folders.folderCount(scout)).toEqual({
			available: 3,
			completed: 2,
			locked: 2,
			total: 5,
		});
		const fresh = folders.folderAt(root, ["classes", "medic"]);
		expect(fresh && folders.folderCount(fresh)).toEqual({
			available: 5,
			completed: 0,
			locked: 4,
			total: 5,
		});
		expect(classes && folders.folderCount(classes).available).toBe(
			CLASS_MASTERY.length * 5 - 2
		);
		// The rank being worked on is the one the screen opens on, and the
		// folder it is in is the active one.
		const [, , third, , fifth] = scout?.contracts ?? [];
		expect(third?.progress).toBe(3);
		expect(scout && folders.nestPick(scout, null)?.id).toBe(third?.id);
		expect(scout && folders.nestPick(scout, fifth?.id ?? "")?.id).toBe(
			fifth?.id
		);
		expect(scout && folders.folderActive(scout)).toBe(true);
		expect(classes && folders.folderActive(classes)).toBe(true);
		const medic = folders.folderAt(root, ["classes", "medic"]);
		expect(medic && folders.folderActive(medic)).toBe(false);
	});

	test("today's orders count as posted, and are active while any are", () => {
		const root = folders.folderTree(visitor(), true, POSTED);
		const orders = folders.folderAt(root, folders.ORDERS_PATH);
		expect(orders && folders.folderCount(orders)).toEqual({
			available: 7,
			completed: 1,
			locked: 0,
			total: 8,
		});
		expect(orders && folders.folderActive(orders)).toBe(true);
		const none = folders.folderTree(visitor(), true, { done: 0, total: 0 });
		const idle = folders.folderAt(none, folders.ORDERS_PATH);
		expect(idle && folders.folderActive(idle)).toBe(false);
	});
});

describe("where a screen's nodes and folders sit", () => {
	test("every count gets a spot on the map for each node and folder", () => {
		for (let contracts = 0; contracts <= 12; contracts += 1) {
			for (let inner = 0; inner <= 9; inner += 1) {
				const layout = nestLayout(contracts, inner);
				expect(layout.nodes).toHaveLength(contracts);
				expect(layout.folders).toHaveLength(inner);
				const spots = [...layout.nodes, ...layout.folders];
				for (const spot of spots) {
					expect(spot.x).toBeGreaterThanOrEqual(0);
					expect(spot.x).toBeLessThanOrEqual(100);
					expect(spot.y).toBeGreaterThanOrEqual(0);
					expect(spot.y).toBeLessThanOrEqual(100);
				}
				const places = spots.map((spot) => `${spot.x},${spot.y}`);
				expect(new Set(places).size).toBe(places.length);
			}
		}
	});

	test("a folder beside a chain hangs off one of its nodes", () => {
		const layout = nestLayout(2, 3);
		expect(layout.dashes).toHaveLength(3);
		for (const dash of layout.dashes) {
			expect(layout.nodes).toContain(dash.from);
			expect(layout.folders).toContain(dash.to);
		}
		expect(nestLayout(0, 5).dashes).toEqual([]);
		expect(nestLayout(5, 0).dashes).toEqual([]);
	});

	test("more than six contracts stand in rows, each row a line of its own", () => {
		for (const count of [7, 8, 9, 10, 11, 12]) {
			const { chains, nodes } = nestLayout(count, 0);
			expect(chains.flat()).toEqual([...nodes]);
			expect(chains.length).toBeGreaterThan(1);
			for (const chain of chains) {
				// One height, read from the left: no line crosses a name.
				expect(new Set(chain.map((spot) => spot.y)).size).toBe(1);
				const xs = chain.map((spot) => spot.x);
				expect(xs).toEqual([...xs].sort((a, b) => a - b));
			}
		}
		expect(nestLayout(5, 0).chains).toHaveLength(1);
		expect(nestLayout(2, 3).chains).toEqual([[...nestLayout(2, 3).nodes]]);
	});
});
