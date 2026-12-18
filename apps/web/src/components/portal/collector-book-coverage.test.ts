import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PortalSnapshot } from "@renown/game-data";
import {
	AOT_MISSION_ROUTES,
	AOT_POOL_ROUTES,
	AOT_ROBOTS,
	BOOK_ROBOTS,
	MVM_MISSIONS,
	robotHeadBadge,
	WORKSHOP_MAPS,
} from "@renown/game-data";

import { robotsChapter } from "./collector-book-enemies";
import { setsOfMode } from "./collector-book-mode-filter";
import { stampsChapter } from "./collector-book-stamps";

// #272: the Map stamps and Enemies chapters come from the pools the game
// runs, so a new map, mission or robot gets its entry with no list to keep,
// and every entry has a real picture: a map's own photo, a robot's own head.
// A picture missing from the asset store fails here, never a blank card.

const MANIFEST = readFileSync(
	join(import.meta.dir, "../../../../../tools/tf-assets/manifest.txt"),
	"utf8"
);
const FALLBACK_MAP_PHOTO = "/assets/maps/mvm_mannworks.png";

const GUEST = { missionContracts: [] } as unknown as PortalSnapshot;

/** A picture the site serves: in the asset store, or a Workshop item's. */
function served(src: string | undefined): boolean {
	if (!src) {
		return false;
	}
	return src.startsWith("https://")
		? true
		: MANIFEST.includes(`  apps/web/public${src}\n`);
}

describe("the book covers every map the game runs", () => {
	const stamps = stampsChapter(GUEST, false);
	const items = stamps.sets.flatMap((set) => set.items);
	const byId = new Map(items.map((item) => [item.id, item]));

	test("every map of every pool has its stamp", () => {
		const mapIds = new Set([
			...MVM_MISSIONS.map((mission) => mission.mapId),
			...WORKSHOP_MAPS.map((map) => map.id),
			...AOT_MISSION_ROUTES.map((route) => route.mapId),
			...AOT_POOL_ROUTES.map((route) => route.mapId),
		]);
		const missing = [...mapIds].filter((id) => !byId.has(`stamp-${id}`));
		expect(missing).toEqual([]);
		expect(items).toHaveLength(mapIds.size);
	});

	test("every stamp has its own map's picture", () => {
		const bad = items.flatMap((item) => {
			const image = item.stamp?.image;
			const ownFallback = item.id === "stamp-mvm_mannworks";
			return served(image) && (ownFallback || image !== FALLBACK_MAP_PHOTO)
				? []
				: [`${item.id}: ${image}`];
		});
		expect(bad).toEqual([]);
	});

	test("an AOT map counts its missions on both sides once", () => {
		const aot = stamps.sets.find((set) => set.id === "stamps-aot");
		for (const item of aot?.items ?? []) {
			const mapId = item.id.replace("stamp-", "");
			const popfiles = new Set(
				[...AOT_MISSION_ROUTES, ...AOT_POOL_ROUTES]
					.filter((route) => route.mapId === mapId)
					.map((route) => route.popfile)
			);
			expect(item.stamp?.missions).toBe(popfiles.size);
		}
	});

	test("Invasion's maps are in the book, under their mode", () => {
		const invasion = setsOfMode(stamps.sets, "invasion").flatMap(
			(set) => set.items
		);
		const attackMaps = new Set(
			AOT_MISSION_ROUTES.filter((route) => route.side === "attack").map(
				(route) => `stamp-${route.mapId}`
			)
		);
		expect(attackMaps.size).toBeGreaterThan(0);
		expect(new Set(invasion.map((item) => item.id))).toEqual(attackMaps);
		for (const item of invasion) {
			expect(item.how).toContain("Invasion");
		}
	});

	test("every stamp names its modes", () => {
		for (const item of items) {
			expect(item.modes?.length ?? 0).toBeGreaterThan(0);
		}
	});
});

describe("the book covers every robot the game sends", () => {
	const chapter = robotsChapter(GUEST, false, null);
	const robots = chapter.sets
		.flatMap((set) => set.items)
		.filter((item) => item.robot);
	const byId = new Map(robots.map((item) => [item.robot?.robot.id, item]));

	test("every robot of every mission, stock and AOT, has its entry", () => {
		const missing = [...BOOK_ROBOTS, ...AOT_ROBOTS]
			.map((robot) => robot.id)
			.filter((id) => !byId.has(id));
		expect(missing).toEqual([]);
		expect(robots).toHaveLength(BOOK_ROBOTS.length);
	});

	test("every robot entry has its head and its wave icon", () => {
		const bad = robots.flatMap((item) => {
			const robot = item.robot?.robot;
			if (!robot) {
				return [item.id];
			}
			const badge = robotHeadBadge(robot);
			const badgeOk =
				robot.kind === "tank" ? badge === null : served(badge ?? "");
			return served(item.image) && badgeOk
				? []
				: [`${item.id}: ${item.image} ${badge}`];
		});
		expect(bad).toEqual([]);
	});

	test("a robot AOT sends lists its AOT missions and modes", () => {
		for (const aot of AOT_ROBOTS) {
			const item = byId.get(aot.id);
			const missionIds = new Set(
				item?.robot?.robot.missions.map((each) => each.missionId)
			);
			for (const sighting of aot.missions) {
				expect(missionIds).toContain(sighting.missionId);
			}
			expect(
				item?.modes?.some(
					(mode) => mode === "aot-defend" || mode === "invasion"
				)
			).toBe(true);
		}
	});

	test("the robots only AOT has get a set of their own", () => {
		const set = chapter.sets.find((each) => each.id === "robots-aot");
		expect(set?.items.length ?? 0).toBeGreaterThan(0);
		const ids = new Set(set?.items.map((item) => item.robot?.robot.id));
		for (const robot of BOOK_ROBOTS.slice(BOOK_ROBOTS.length - ids.size)) {
			expect(ids).toContain(robot.id);
		}
	});
});
