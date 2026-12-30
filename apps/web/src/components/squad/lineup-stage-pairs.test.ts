import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as THREE from "three";

import type { Built } from "./lineup-stage-kit";
import {
	leavePair,
	pairClips,
	type StagePair,
	standsPaired,
	startPair,
} from "./lineup-stage-pairs";
import { arrangeMercs } from "./lineup-stage-place";
import { FARTHEST_APART, OPENING_APART } from "./lineup-stage-reach";
import { endTaunt, stepTaunt, tauntClips } from "./lineup-stage-taunts";

// Two mercs in one partner taunt: each plays his own half, in time, face to
// face, and goes home when the other leaves. Clips made here, no real files.

const LAYOUT = { feetPx: 0, maxColumnPx: 210, perRow: 4 };
const opening = { file: "open", seconds: 0 };
const PAIR: StagePair = {
	halves: {
		apart: 0.8,
		joiner: { file: "joiner", seconds: 0 },
		starter: { file: "starter", seconds: 0 },
	},
	opening,
};

const realNow = performance.now;
let seconds = 0;
beforeEach(() => {
	seconds = 100;
	performance.now = () => seconds * 1000;
});
afterEach(() => {
	performance.now = realNow;
});

/** A clip that lifts the "hand" bone to `height` over its length. */
function clip(name: string, length: number, height: number) {
	return new THREE.AnimationClip(name, length, [
		new THREE.VectorKeyframeTrack(
			"hand.position",
			[0, length],
			[0, 0, 0, 0, height, 0]
		),
	]);
}
const FILES: Record<string, THREE.AnimationClip> = {
	joiner: clip("joiner", 3, 30),
	open: clip("open", 2, 5),
	starter: clip("starter", 4, 40),
};
const clipsOf = (missing: readonly string[] = []) =>
	tauntClips({
		loadAsync: (url) => {
			const found = missing.includes(url) ? undefined : FILES[url];
			return found
				? Promise.resolve({ animations: [found] })
				: Promise.reject(new Error("no file"));
		},
	});

function merc(x: number, grow = 1): Built {
	const root = new THREE.Group();
	const hand = new THREE.Object3D();
	hand.name = "hand";
	root.add(hand);
	const holder = new THREE.Group();
	holder.add(root);
	return {
		classId: "heavy",
		clips: [],
		holder,
		holdsAsStock: true,
		pair: null,
		place: {
			grow,
			row: 0,
			scale: 1,
			shadow: null,
			size: grow,
			x,
			yaw: x < 0 ? 0.38 : -0.38,
			z: 0,
		},
		root,
		taunt: null,
	} as unknown as Built;
}
const handOf = (built: Built) =>
	built.root.getObjectByName("hand")?.position.y ?? Number.NaN;

/** One frame of the stage, `later` seconds on. */
function frame(live: readonly Built[], later: number) {
	seconds += later;
	for (const built of live) {
		stepTaunt(built, false);
	}
	arrangeMercs(live, LAYOUT, 100);
}

async function start(one: Built, two: Built, pair = PAIR, still = false) {
	const clips = await pairClips(clipsOf(), [one, two], pair);
	if (!clips) {
		throw new Error("no clips");
	}
	startPair(THREE, [one, two], clips, still);
}

function expectHome(built: Built) {
	expect(built.pair).toBeNull();
	expect(built.taunt).toBeNull();
	expect(built.holder.position.x).toBeCloseTo(built.place.x);
	expect(built.holder.position.z).toBeCloseTo(0);
	expect(built.holder.rotation.y).toBeCloseTo(built.place.yaw);
	expect(built.holder.scale.x).toBeCloseTo(built.place.size);
}

describe("the clips of a pair", () => {
	test("are the starter's half and the joiner's half", async () => {
		const found = await pairClips(clipsOf(), [merc(0), merc(1)], PAIR);
		expect(found?.apart).toBe(0.8);
		expect(found?.clips.map((one) => one.clip.name)).toEqual([
			"starter",
			"joiner",
		]);
	});

	test("are the opening move on both when a half is missing", async () => {
		for (const missing of ["starter", "joiner"]) {
			// biome-ignore lint/performance/noAwaitInLoops: one case at a time
			const found = await pairClips(
				clipsOf([missing]),
				[merc(0), merc(1)],
				PAIR
			);
			expect(found?.clips.map((one) => one.clip.name)).toEqual([
				"open",
				"open",
			]);
		}
	});
});

describe("two mercs in a partner taunt", () => {
	test("play their own halves in time, to one end", async () => {
		const [one, two] = [merc(-1.5), merc(1.5)];
		await start(one, two);
		expect(one.taunt?.at).toBe(two.taunt?.at as number);
		expect(one.taunt?.ends).toBe(two.taunt?.ends as number);
		for (const time of [1, 2, 2.9]) {
			frame([one, two], 100 + time - seconds);
			expect(one.taunt?.action.time).toBeCloseTo(time);
			expect(two.taunt?.action.time).toBeCloseTo(time);
			expect(handOf(one)).toBeCloseTo(time * 10);
			expect(handOf(two)).toBeCloseTo(time * 10);
		}
		// The shorter half holds its last frame, it does not start again.
		frame([one, two], 0.6);
		expect(handOf(two)).toBeCloseTo(30);
		expect(handOf(one)).toBeCloseTo(35);
		frame([one, two], 1);
		expectHome(one);
		expectHome(two);
	});

	test("face each other, as far apart as the taunt says", async () => {
		for (const [from, to] of [
			[-1.5, 1.5],
			[1.5, -0.5],
		] as const) {
			const [one, two] = [merc(from), merc(to)];
			// biome-ignore lint/performance/noAwaitInLoops: one case at a time
			await start(one, two);
			frame([one, two], 1);
			const [left, right] = from < to ? [one, two] : [two, one];
			expect(left.holder.position.x).toBeCloseTo((from + to) / 2 - 0.4);
			expect(right.holder.position.x).toBeCloseTo((from + to) / 2 + 0.4);
			expect(left.holder.rotation.y).toBeCloseTo(Math.PI / 2);
			expect(right.holder.rotation.y).toBeCloseTo(-Math.PI / 2);
			expect(left.holder.position.z).toBe(right.holder.position.z);
		}
	});

	test("are one size, and stand farther apart when larger", async () => {
		const [one, two] = [merc(0, 1.5), merc(1)];
		await start(one, two);
		frame([one, two], 1);
		expect(two.holder.scale.x).toBeCloseTo(one.holder.scale.x);
		expect(two.holder.position.x - one.holder.position.x).toBeCloseTo(1.2);
	});

	test("hold the same moment still with reduced motion", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two, PAIR, true);
		arrangeMercs([one, two], LAYOUT, 100);
		expect(one.taunt?.action.time).toBeCloseTo(1.2);
		expect(two.taunt?.action.time).toBeCloseTo(1.2);
		expect(one.holder.rotation.y).toBeCloseTo(Math.PI / 2);
	});
});

describe("when a partner goes", () => {
	test("the other one walks home when he leaves the stage", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two);
		frame([one, two], 1);
		endTaunt(two);
		two.pair = null;
		frame([one], 0.03);
		expect(one.pair?.leaving).toBe(true);
		frame([one], 0.31);
		expectHome(one);
	});

	test("the other one walks home when he plays something else", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two);
		frame([one, two], 1);
		leavePair(two);
		frame([one, two], 0.31);
		expectHome(one);
		expectHome(two);
	});

	test("the first partner goes home when a third merc takes over", async () => {
		const [one, two, third] = [merc(-1), merc(0), merc(1)];
		const live = [one, two, third];
		await start(one, two);
		frame(live, 1);
		await start(one, third);
		frame(live, 0.5);
		expectHome(two);
		expect(one.pair?.partner).toBe(third);
		expect(one.pair?.leaving).toBe(false);
		expect(one.holder.position.x).toBeCloseTo(-0.4);
	});

	test("two whose places change meet between the new ones", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two);
		frame([one, two], 1);
		two.place = { ...two.place, x: 2 };
		frame([one, two], 0.1);
		expect(one.holder.position.x).toBeCloseTo(0.1);
		expect(two.holder.position.x).toBeCloseTo(0.9);
	});

	test("meet inside a stage too narrow for halfway", async () => {
		const [one, two] = [merc(0), merc(2)];
		await start(one, two);
		frame([one, two], 1);
		const apart = two.holder.position.x - one.holder.position.x;
		expect(one.holder.position.x + apart / 2).toBeCloseTo(1);
		arrangeMercs([one, two], LAYOUT, 100, 1.3);
		expect(two.holder.position.x).toBeCloseTo(0.9);
		expect(two.holder.position.x - one.holder.position.x).toBeCloseTo(apart);
		// Too narrow for both: in the middle of it.
		arrangeMercs([one, two], LAYOUT, 100, 0.5);
		expect(two.holder.position.x).toBeCloseTo(apart / 2);
	});
});

describe("two mercs who both play the opening move", () => {
	/** A merc with a right hand, which a clip holds out `reach` in front. */
	function reaching(x: number, grow = 1) {
		const built = merc(x, grow);
		const right = new THREE.Object3D();
		right.name = "bip_hand_R";
		right.position.z = 0.1;
		built.root.add(right);
		return { built, right };
	}
	const reachClip = (reach: number) => ({
		clip: new THREE.AnimationClip("open", 2, [
			new THREE.VectorKeyframeTrack(
				"bip_hand_R.position",
				[0, 1, 2],
				[0, 0, reach, 0, 0, reach, 0, 0, reach]
			),
		]),
		keepsWeapon: true,
	});
	/** Where the two stand in the taunt, and their hands before it. */
	function apartWith(reach: number, grow = 1) {
		const [one, two] = [reaching(-1, grow), reaching(1)];
		const clips = [reachClip(reach), reachClip(reach)] as const;
		startPair(THREE, [one.built, two.built], { apart: null, clips }, false);
		frame([one.built, two.built], 1);
		return {
			apart: two.built.holder.position.x - one.built.holder.position.x,
			one,
			two,
		};
	}

	test("stand so that their hands meet", () => {
		const { apart, one, two } = apartWith(0.3);
		const palms = [one, two].map(
			({ right }) => right.getWorldPosition(new THREE.Vector3()).x
		);
		expect(apart).toBeCloseTo(0.74);
		expect((palms[1] ?? 0) - (palms[0] ?? 0)).toBeCloseTo(0.14);
	});

	test("never stand in each other, nor farther apart than two arms", () => {
		expect(apartWith(0).apart).toBeCloseTo(0.5);
		expect(apartWith(3).apart).toBeCloseTo(FARTHEST_APART);
	});

	test("do not step back for an arm that swings out for a moment", () => {
		const [one, two] = [reaching(-1), reaching(1)];
		const swing = {
			clip: new THREE.AnimationClip("swing", 2, [
				new THREE.VectorKeyframeTrack(
					"bip_hand_R.position",
					[0, 0.2, 0.4, 2],
					[0, 0, 0.3, 0, 0, 0.9, 0, 0, 0.3, 0, 0, 0.3]
				),
			]),
			keepsWeapon: true,
		};
		startPair(
			THREE,
			[one.built, two.built],
			{ apart: null, clips: [swing, swing] },
			false
		);
		frame([one.built, two.built], 1);
		expect(
			two.built.holder.position.x - one.built.holder.position.x
		).toBeCloseTo(0.74);
	});

	test("stand farther apart when they are larger", () => {
		expect(apartWith(0.3, 1.5).apart).toBeCloseTo(0.74 * 1.5);
	});

	test("stand an arm's length each apart when no hands are known", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two, { halves: null, opening });
		frame([one, two], 1);
		expect(two.holder.position.x - one.holder.position.x).toBeCloseTo(
			OPENING_APART
		);
	});

	test("are as they stood when it is over", () => {
		const { one, two } = apartWith(0.3);
		frame([one.built, two.built], 5);
		expectHome(one.built);
		expect(one.right.position.z).toBeCloseTo(0.1);
	});

	test("count as a pair only while they stand together", async () => {
		const [one, two] = [merc(-1), merc(1)];
		await start(one, two);
		expect(standsPaired(one)).toBe(false);
		frame([one, two], 1);
		expect(standsPaired(one)).toBe(true);
		leavePair(one);
		frame([one, two], 0.1);
		expect(standsPaired(one)).toBe(false);
	});
});
