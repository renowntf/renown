// The page tools/robot-heads-render.ts opens in headless Chrome: it builds
// each robot head with the site's own robot stage (buildRenownRobot, BLU,
// the robot light) and the head view ported from titan.tf's bounties
// (robot-head-view.ts), draws it on a see-through square and posts the PNG
// back. Nothing here ships with the site.

import type { Group } from "three";
import {
	lightStage,
	shadeModel,
} from "../apps/web/src/components/portal/merc-stage-look";
import { showWornBodygroups } from "../apps/web/src/lib/tf-stage/bodygroups";
import { ITEM_MARK } from "../apps/web/src/lib/tf-stage/dress";
import { loadStageKit } from "../apps/web/src/lib/tf-stage/kit";
import type { BuiltMerc } from "../apps/web/src/lib/tf-stage/merc-build";
import { createTeamSkins } from "../apps/web/src/lib/tf-stage/team-skins";
import { disposeTree } from "../apps/web/src/lib/tf-stage/tree";
import { TF_ASSET_URL } from "../apps/web/src/lib/tf-stage-renown/catalog";
import {
	buildRenownRobot,
	robotModelUrl,
} from "../apps/web/src/lib/tf-stage-renown/robot";
import {
	aimRobotHead,
	HEAD_YAW,
} from "../apps/web/src/lib/tf-stage-renown/robot-head-view";
import type { MvmRobotPreview } from "../packages/game-data/src/mvm-robot-loadout";
import { robotDrawsItems } from "../packages/game-data/src/mvm-robot-preview";

export interface HeadJob {
	look: string;
	/** Null for the Tank. */
	preview: MvmRobotPreview | null;
}

/** Drawn larger than the biggest still and scaled down, for clean edges. */
const DRAW_PX = 1024;

async function send(path: string, body: Blob | string): Promise<void> {
	await fetch(path, { body, method: "POST" });
}

/** The models drawn on the head, as loaded: every item mesh left visible. */
function shownItems(root: Group): string[] {
	const shown = new Set<string>();
	root.traverse((node) => {
		const marked = node.userData.robotItem as string | undefined;
		if (marked && node.userData[ITEM_MARK] && node.visible) {
			shown.add(marked);
		}
	});
	return [...shown];
}

async function drawAll(jobs: readonly HeadJob[]): Promise<void> {
	const kit = await loadStageKit();
	const { GLTFLoader, MeshoptDecoder, THREE } = kit;
	const canvas = document.createElement("canvas");
	const renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
		canvas,
		preserveDrawingBuffer: true,
	});
	renderer.setSize(DRAW_PX, DRAW_PX, false);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.NeutralToneMapping;
	const scene = new THREE.Scene();
	await lightStage(THREE, renderer, scene, true);
	const loader = new GLTFLoader();
	loader.setMeshoptDecoder(MeshoptDecoder);
	const skins = createTeamSkins(kit, TF_ASSET_URL);
	const camera = new THREE.PerspectiveCamera(22, 1, 0.01, 200);

	/** The robot as the stage builds it, or the Tank as it is. */
	async function robot(preview: MvmRobotPreview | null): Promise<BuiltMerc> {
		const gltf = await loader.loadAsync(
			robotModelUrl(preview?.model ?? "tank")
		);
		if (!preview) {
			showWornBodygroups(gltf.scene);
			return { head: null, root: gltf.scene } as unknown as BuiltMerc;
		}
		const { merc, worn } = await buildRenownRobot({
			gltf,
			kit,
			load: async (url) => {
				const item = await loader.loadAsync(url);
				item.scene.traverse((node) => {
					node.userData.robotItem = url.split("/").at(-1);
				});
				return item;
			},
			preview,
			reducedMotion: true,
			skins,
		});
		const missing = preview.wear.filter((each) => !worn.has(each.model));
		if (missing.length > 0) {
			throw new Error(
				`no model for ${missing.map((each) => each.model).join(", ")}`
			);
		}
		// A Sentry Buster has no head of its own: the bomb it is is its face.
		return robotDrawsItems(preview.model) ? merc : { ...merc, head: null };
	}

	for (const { look, preview } of jobs) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: one robot on the GPU at a time.
			const merc = await robot(preview);
			const holder = new THREE.Group().add(merc.root);
			scene.add(holder);
			shadeModel(THREE, holder, false, true);
			const cut = aimRobotHead(THREE, camera, merc, holder);
			holder.rotation.y = HEAD_YAW;
			holder.updateMatrixWorld(true);
			renderer.clippingPlanes = cut ? [cut] : [];
			renderer.render(scene, camera);
			const png = await new Promise<Blob | null>((done) =>
				canvas.toBlob(done, "image/png")
			);
			if (!png) {
				throw new Error("no picture");
			}
			const items = shownItems(holder).join(" ");
			await send(
				`/done?look=${encodeURIComponent(look)}&items=${encodeURIComponent(items)}`,
				png
			);
			scene.remove(holder);
			disposeTree(THREE, holder);
		} catch (error) {
			await send(
				`/failed?look=${encodeURIComponent(look)}`,
				error instanceof Error ? (error.stack ?? error.message) : String(error)
			);
		}
	}
	await send("/end", "");
}

fetch("/jobs")
	.then((response) => response.json() as Promise<HeadJob[]>)
	.then(drawAll)
	.catch((error: unknown) => send("/broken", String(error)));
