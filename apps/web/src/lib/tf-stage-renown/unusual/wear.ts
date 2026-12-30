// The Unusual effect of a hat on a merc of the site. Every stage builds its
// mercs with buildRenownMerc (merc.ts), which calls this once, so the
// loadout, the lobby, the podium and the end screen all show it.
//
// The effect hangs on the head bone, where TF2 puts it. It steps when the
// stage places its scene and only goes on after it was really drawn, so a
// stage that is scrolled away or covered spends nothing. It is left out with
// reduced motion and in low performance mode (slow phones). An effect the
// site cannot play, or that does not load, shows nothing.

import type { TfClassLoadout } from "@renown/game-data";
import type * as Three from "three";

import { lowPerfOn } from "@/lib/low-perf/store";

import { type ClassCatalog, wornEntry } from "../catalog";
import { type Drawing, drawSystem, type Eye } from "./draw";
import { type EffectDef, loadEffect, spriteUrl } from "./effect";
import { type ControlPoint, controlPoint } from "./live";
import { lengthOf, unit, vec } from "./math";
import { type Play, playEffect, STEP } from "./play";

/** Seconds an effect has played when it first shows: a hat that is worn has
 * its effect all along. */
const WARM = 1.5;
/** A stage that stood still goes on from here, not from where it would be. */
const CATCH_UP = 0.1;
/** A stage may place its scene several times for one picture. */
const LEAST_WAIT = 0.008;
/** The merc was put somewhere else, inches in one step: start over there. */
const JUMP = 60;
/** The most particles of one system on the graphics card. */
const MOST = 1000;

/** The effects on a merc's hats and misc items, each once. */
export function wornEffects(
	catalog: ClassCatalog,
	loadout: TfClassLoadout
): number[] {
	const effects = loadout.flatMap((item) =>
		item.effect !== undefined && wornEntry(catalog, item)?.s === "cosmetic"
			? [item.effect]
			: []
	);
	return [...new Set(effects)];
}

/** The head bone as TF2's control point, in inches with z up, and how long
 * an inch is in the stage. */
export function headPoint(world: Three.Matrix4): {
	inch: number;
	point: ControlPoint;
} {
	const e = world.elements;
	const column = (at: number) =>
		vec(e[at] ?? 0, -(e[at + 2] ?? 0), e[at + 1] ?? 0);
	const forward = column(0);
	const inch = lengthOf(forward) || 1;
	const place = column(12);
	return {
		inch,
		point: {
			...controlPoint(vec(place.x / inch, place.y / inch, place.z / inch)),
			forward: unit(forward),
			left: unit(column(4)),
			up: unit(column(8)),
		},
	};
}

function inScene(object: Three.Object3D): boolean {
	let above: Three.Object3D | null = object;
	while (above.parent) {
		above = above.parent;
	}
	return (above as Three.Scene).isScene === true;
}

/** One effect hung on a head: its drawings, and its clock. */
class WornEffect {
	private readonly drawings: Drawing[];
	private readonly effect: EffectDef;
	private readonly seed: number;
	private drawn = true;
	private eye: Eye | null = null;
	private inch = 1;
	private last: number | null = null;
	private owed = 0;
	private play: Play;
	private point: ControlPoint | null = null;

	constructor(
		THREE: typeof Three,
		effect: EffectDef,
		sprites: ReadonlyMap<string, Three.Texture>,
		seed: number
	) {
		this.effect = effect;
		this.seed = seed;
		this.play = playEffect(effect, seed);
		const view = new THREE.Vector3();
		this.drawings = this.play.systems.flatMap(({ def }, system) =>
			def.draw.flatMap((draw, nth) => {
				const sprite = sprites.get(draw.sprite);
				if (!sprite) {
					return [];
				}
				const drawing = drawSystem(
					THREE,
					() => this.play.systems[system],
					draw,
					effect.sprites[draw.sprite],
					sprite,
					{
						order: 10 + system + nth / 10,
						room: Math.min(def.max, MOST),
						step: STEP,
					}
				);
				drawing.mesh.onBeforeRender = (_renderer, _scene, camera) => {
					this.drawn = true;
					view.setFromMatrixPosition(camera.matrixWorld);
					view.divideScalar(this.inch);
					this.eye = { x: view.x, y: -view.z, z: view.y };
				};
				return [drawing];
			})
		);
	}

	get meshes(): Three.Mesh[] {
		return this.drawings.map(({ mesh }) => mesh);
	}

	dispose() {
		for (const drawing of this.drawings) {
			drawing.dispose();
		}
	}

	/** Follows the head; `now` in seconds. */
	follow(world: Three.Matrix4, now: number) {
		if (!this.drawn || (this.last !== null && now - this.last < LEAST_WAIT)) {
			return;
		}
		const { inch, point } = headPoint(world);
		const before = this.point;
		const resized = Math.abs(inch / this.inch - 1) > 0.01;
		const away = before
			? Math.hypot(
					point.at.x - before.at.x,
					point.at.y - before.at.y,
					point.at.z - before.at.z
				)
			: 0;
		if (!before || resized || away > JUMP) {
			this.begin(inch, point);
		} else {
			this.owed += Math.min(now - (this.last ?? now), CATCH_UP);
			this.advance(before, point);
		}
		this.last = now;
		this.drawn = false;
		for (const drawing of this.drawings) {
			drawing.write(inch, this.eye);
		}
	}

	private begin(inch: number, point: ControlPoint) {
		this.play = playEffect(this.effect, this.seed);
		this.inch = inch;
		this.owed = 0;
		this.point = { ...point, was: { ...point, was: null } };
		for (let time = 0; time < WARM; time += STEP) {
			this.play.step(this.point);
		}
	}

	/** Takes the steps that are due, the head moving evenly through them. */
	private advance(from: ControlPoint, to: ControlPoint) {
		const steps = Math.floor(this.owed / STEP + 1e-6);
		if (steps === 0) {
			return;
		}
		this.owed = Math.max(this.owed - steps * STEP, 0);
		let was: ControlPoint = { ...from, was: null };
		for (let step = 1; step <= steps; step += 1) {
			const way = step / steps;
			const next: ControlPoint = {
				...to,
				at: vec(
					from.at.x + (to.at.x - from.at.x) * way,
					from.at.y + (to.at.y - from.at.y) * way,
					from.at.z + (to.at.z - from.at.z) * way
				),
				was,
			};
			this.play.step(next);
			was = { ...next, was: null };
		}
		this.point = to;
	}
}

/** The effect's textures; null when one does not load. */
async function loadSprites(
	THREE: typeof Three,
	effect: EffectDef
): Promise<Map<string, Three.Texture> | null> {
	const loader = new THREE.TextureLoader();
	const names = Object.keys(effect.sprites);
	const loads = await Promise.allSettled(
		names.map((name) => loader.loadAsync(spriteUrl(name)))
	);
	const sprites = new Map<string, Three.Texture>();
	for (const [index, load] of loads.entries()) {
		if (load.status === "fulfilled") {
			// As TF2's shader reads it: the plain numbers, the first row on top.
			load.value.colorSpace = THREE.NoColorSpace;
			load.value.flipY = false;
			sprites.set(names[index] ?? "", load.value);
		}
	}
	if (sprites.size < names.length) {
		free(sprites);
		return null;
	}
	return sprites;
}

function free(sprites: ReadonlyMap<string, Three.Texture>) {
	for (const sprite of sprites.values()) {
		sprite.dispose();
	}
}

/** What wearing needs of a merc (BuiltMerc). */
interface Wearer {
	head: Three.Object3D | null;
	release: () => void;
}

/**
 * Shows the effects of the merc's hats on him. The merc does not wait for
 * them; they come when their files are here and go with him. Gives back a
 * promise for the tests.
 */
export async function wearEffects(
	THREE: typeof Three,
	merc: Wearer,
	effects: readonly number[],
	reducedMotion: boolean
): Promise<void> {
	const { head } = merc;
	if (!head || effects.length === 0 || reducedMotion || lowPerfOn()) {
		return;
	}
	let gone = false;
	const worn: { effect: WornEffect; sprites: Map<string, Three.Texture> }[] =
		[];
	const holder = new THREE.Object3D();
	const stop = () => {
		for (const { effect, sprites } of worn.splice(0)) {
			effect.dispose();
			free(sprites);
		}
	};
	const { release } = merc;
	merc.release = () => {
		gone = true;
		stop();
		holder.removeFromParent();
		release();
	};

	const place = holder.updateMatrixWorld.bind(holder);
	holder.updateMatrixWorld = (force) => {
		place(force);
		if (worn.length === 0 || !inScene(holder)) {
			return;
		}
		// Low performance mode can come on while he stands there.
		if (lowPerfOn()) {
			stop();
			return;
		}
		const now = performance.now() / 1000;
		for (const { effect } of worn) {
			effect.follow(head.matrixWorld, now);
		}
	};
	head.add(holder);

	await Promise.all(
		effects.map(async (id) => {
			const effect = await loadEffect(id);
			const sprites = effect && !gone ? await loadSprites(THREE, effect) : null;
			if (!(effect && sprites)) {
				return;
			}
			if (gone) {
				free(sprites);
				return;
			}
			try {
				const made = new WornEffect(THREE, effect, sprites, id + 1);
				worn.push({ effect: made, sprites });
				holder.add(...made.meshes);
			} catch (error) {
				// An operator of a newer file: the hat shows no effect.
				console.warn(`Unusual effect ${id} not shown`, error);
				free(sprites);
			}
		})
	);
}
