// Every robot head is framed the same, in the middle of its square: the
// head view (robot-head-view.ts aimRobotHead) on every look the render tool
// draws (robotHeadLooks: every robot of the Collector's Book, its variants
// and the bosses in the season's hat), on the real robot built the way the
// site builds it (robot-real.ts), and the stills it drew
// (tools/robot-heads-render.ts, public/assets/renown/robots/heads/large).
// - The fit: what is drawn (each triangle left above the cut, as the camera
//   sees it after the head's turn) projects to a box in the middle of the
//   frame both ways (CENTRE), its larger side 1 / HEAD_MARGIN of the frame,
//   and all of it inside the frame with room to spare (EDGE).
// - The stills: each picture's drawn pixels sit in its middle (STILL_CENTRE)
//   and clear of every edge (STILL_EDGE), so a hat or a helmet is never cut
//   off at the top. Where the site shows them: tools/robot-heads-layout.ts.
// One case per fault: the camera aimed at the middle of the cut and the
// hat's top (a head drawn high when nothing is drawn down to the cut), the
// box taken before the head's turn, a hat taller than the frame.
//
// Limits, from this check's numbers on 18 Dec 2026: the fit is centred to
// under 0.001 of the frame; the stills are centred to within 1% and keep
// at least 7% of their side clear of every edge.

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	MVM_ROBOTS,
	type MvmRobotLoadout,
	robotDrawsItems,
	robotHeadLook,
	robotHeadLooks,
	robotPreview,
} from "@renown/game-data";
// biome-ignore lint/performance/noNamespaceImport: the head view takes the three.js namespace itself, as the page that draws the stills gives it
import * as THREE from "three";

import { showWornBodygroups } from "../tf-stage/bodygroups";
import type { BuiltMerc } from "../tf-stage/merc-build";
import { loadGlbFile } from "./grip";
import { GLB_TIMEOUT, RENOWN_PUBLIC } from "./real-assets";
import {
	aimRobotHead,
	drawnPoints,
	HEAD_FOV,
	HEAD_MARGIN,
} from "./robot-head-view";
import { build, fileOf, SITE } from "./robot-real";

/** How far the drawn box's middle may sit from the frame's, in the frame's
 * own units (-1 to 1 both ways). */
const CENTRE = 0.01;
/** How near the frame's edge anything drawn may come, in the same units. */
const EDGE = 0.9;
/** A still's drawn pixels: their middle to the picture's, as a share of its
 * side. */
const STILL_CENTRE = 0.02;
/** A still's drawn pixels keep this share of its side clear of each edge. */
const STILL_EDGE = 0.05;
/** A pixel is drawn at this alpha (of 255) and over: the soft rim of the
 * antialiased edge is not. */
const DRAWN_ALPHA = 24;

const LOOKS = [...robotHeadLooks()];

/** The robot as the render tool builds it (tools/robot-heads-page.ts), or
 * the Tank as it is. */
async function robotOf(loadout: MvmRobotLoadout | null): Promise<BuiltMerc> {
	if (!loadout) {
		const file = fileOf(`${SITE}robots/models/tank.glb`);
		if (!file) {
			throw new Error("no tank model");
		}
		const gltf = await loadGlbFile(file);
		showWornBodygroups(gltf.scene);
		return { head: null, root: gltf.scene } as unknown as BuiltMerc;
	}
	const preview = robotPreview(loadout);
	const { merc } = await build(preview);
	// A Sentry Buster has no head of its own: the bomb it is is its face.
	return robotDrawsItems(preview.model) ? merc : { ...merc, head: null };
}

function hereFor(loadout: MvmRobotLoadout | null): boolean {
	return Boolean(
		fileOf(
			`${SITE}robots/models/${loadout ? robotPreview(loadout).model : "tank"}.glb`
		)
	);
}

describe("the head view frames every robot's head in the middle", () => {
	test("every robot of the roster has its look drawn", () => {
		const looks = new Set(LOOKS.map(([look]) => look));
		const left = MVM_ROBOTS.flatMap((robot) => [
			robot.loadout,
			...(robot.loadoutVariants ?? []).map((variant) => variant.loadout),
		])
			.map((loadout) => robotHeadLook(loadout))
			.filter((look) => !looks.has(look));
		expect(left).toEqual([]);
	});

	for (const [look, loadout] of LOOKS) {
		test.skipIf(!hereFor(loadout))(
			look,
			async () => {
				const merc = await robotOf(loadout);
				const holder = new THREE.Group().add(merc.root);
				const camera = new THREE.PerspectiveCamera(HEAD_FOV, 1, 0.01, 200);
				const cut = aimRobotHead(THREE, camera, merc, holder);
				// Only a robot with a head is cut below the jaw.
				expect(cut !== null).toBe(merc.head !== null);
				const points = drawnPoints(
					THREE,
					holder,
					cut ? -cut.constant : Number.NEGATIVE_INFINITY
				);
				expect(points.length).toBeGreaterThan(0);
				const box = new THREE.Box2();
				const seen = new THREE.Vector3();
				for (const point of points) {
					seen.copy(point).project(camera);
					// In front of the camera, not behind it.
					expect(seen.z).toBeLessThan(1);
					box.expandByPoint(new THREE.Vector2(seen.x, seen.y));
				}
				const middle = box.getCenter(new THREE.Vector2());
				const size = box.getSize(new THREE.Vector2());
				expect(Math.abs(middle.x)).toBeLessThan(CENTRE);
				expect(Math.abs(middle.y)).toBeLessThan(CENTRE);
				expect(Math.max(size.x, size.y) / 2).toBeCloseTo(1 / HEAD_MARGIN, 2);
				for (const edge of [box.min.x, box.min.y, box.max.x, box.max.y]) {
					expect(Math.abs(edge)).toBeLessThan(EDGE);
				}
			},
			GLB_TIMEOUT
		);
	}
});

/** sharp, as the render tool loads it: Next's own copy. */
interface Pixels {
	data: Buffer;
	info: { channels: number; height: number; width: number };
}
interface SharpPipeline {
	ensureAlpha: () => SharpPipeline;
	raw: () => SharpPipeline;
	toBuffer: (options: { resolveWithObject: true }) => Promise<Pixels>;
}
const WEB = fileURLToPath(new URL("../../..", import.meta.url));
const NEXT = join(WEB, "node_modules/next");
const sharp = existsSync(NEXT)
	? (createRequire(join(realpathSync(NEXT), "package.json"))("sharp") as (
			input: Buffer
		) => SharpPipeline)
	: null;

function stillOf(look: string): string {
	return join(RENOWN_PUBLIC, "robots/heads/large", `${look}.webp`);
}

describe("every robot head still has its head in the middle", () => {
	for (const [look] of LOOKS) {
		test.skipIf(!(sharp && existsSync(stillOf(look))))(look, async () => {
			const { data, info } = await (sharp as (input: Buffer) => SharpPipeline)(
				readFileSync(stillOf(look))
			)
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			let left = info.width;
			let top = info.height;
			let right = -1;
			let bottom = -1;
			for (let y = 0; y < info.height; y += 1) {
				for (let x = 0; x < info.width; x += 1) {
					const alpha = data[(y * info.width + x) * info.channels + 3] ?? 0;
					if (alpha >= DRAWN_ALPHA) {
						left = Math.min(left, x);
						right = Math.max(right, x + 1);
						top = Math.min(top, y);
						bottom = Math.max(bottom, y + 1);
					}
				}
			}
			expect(right).toBeGreaterThan(left);
			const across = (left + right) / 2 / info.width - 0.5;
			const down = (top + bottom) / 2 / info.height - 0.5;
			expect(Math.abs(across)).toBeLessThan(STILL_CENTRE);
			expect(Math.abs(down)).toBeLessThan(STILL_CENTRE);
			expect(
				Math.min(
					left / info.width,
					top / info.height,
					1 - right / info.width,
					1 - bottom / info.height
				)
			).toBeGreaterThan(STILL_EDGE);
		});
	}
});
