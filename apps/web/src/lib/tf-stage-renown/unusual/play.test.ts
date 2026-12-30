// The player of the Unusual effects: when particles come and go, how they
// move, and that one effect always plays the same way.

import { describe, expect, test } from "bun:test";

import { vec } from "./math";
import { playEffect, STEP } from "./play";
import {
	burst,
	effect,
	firstOf,
	hatAt,
	living,
	played,
	playFor,
	system,
} from "./test-kit";

const DECAY = { op: "Lifespan Decay" };
const MOVE = { op: "Movement Basic" };

describe("coming and going", () => {
	test("a steady flow brings its number a second", () => {
		const flow = { emission_rate: 20, op: "emit_continuously" };
		const live = played({ emitters: [flow], initializers: [living(9)] }, 2);
		expect(live.particles.length).toBeGreaterThanOrEqual(39);
		expect(live.particles.length).toBeLessThanOrEqual(40);
	});

	test("a flow with an end stops there", () => {
		const flow = {
			emission_duration: 0.5,
			emission_rate: 20,
			emission_start_time: 0.5,
			op: "emit_continuously",
		};
		expect(played({ emitters: [flow] }, 0.4).particles).toHaveLength(0);
		const after = played({ emitters: [flow] }, 3).particles.length;
		expect(after).toBeGreaterThanOrEqual(9);
		expect(after).toBeLessThanOrEqual(11);
	});

	test("a burst comes once, and dies when its life is over", () => {
		const parts = {
			emitters: [burst(12)],
			initializers: [living(1)],
			operators: [DECAY],
		};
		expect(played(parts, 0.9).particles).toHaveLength(12);
		expect(played(parts, 1.2).particles).toHaveLength(0);
	});

	test("never more than the system may have", () => {
		const live = played({ emitters: [burst(50)], initial: 5, max: 8 }, 1);
		expect(live.particles).toHaveLength(8);
	});

	test("a system below waits for its delay", () => {
		const play = playEffect(
			effect(
				system({ children: [{ delay: 0.5, system: 1 }] }),
				system({ emitters: [burst(3)] })
			),
			1
		);
		playFor(play, 0.4);
		expect(firstOf(play, 1).particles).toHaveLength(0);
		playFor(play, 0.2);
		expect(firstOf(play, 1).particles).toHaveLength(3);
	});
});

describe("moving", () => {
	test("gravity pulls a particle down like in TF2", () => {
		const live = played(
			{
				emitters: [burst(1)],
				operators: [{ ...MOVE, gravity: [0, 0, -100] }],
			},
			1
		);
		// Half of 100 inches a second each second, after one second.
		expect(live.particles[0]?.pos.z).toBeCloseTo(-50, -0.5);
	});

	test("a speed at birth carries on, and drag slows it", () => {
		const fast = {
			op: "Velocity Random",
			speed_in_local_coordinate_system_max: [60, 0, 0],
			speed_in_local_coordinate_system_min: [60, 0, 0],
		};
		const parts = { emitters: [burst(1)], initializers: [fast] };
		const free = played({ ...parts, operators: [MOVE] }, 1).particles[0];
		const slowed = played(
			{ ...parts, operators: [{ ...MOVE, drag: 0.1 }] },
			1
		).particles[0];
		expect(free?.pos.x).toBeCloseTo(60, 1);
		expect(slowed?.pos.x).toBeGreaterThan(5);
		expect(slowed?.pos.x).toBeLessThan(30);
	});

	test("a limit on the distance holds it", () => {
		const live = played(
			{
				constraints: [
					{
						"maximum distance": 10,
						op: "Constrain distance to control point",
					},
				],
				emitters: [burst(4)],
				operators: [
					{ ...MOVE, gravity: [0, 0, 500], "max constraint passes": 3 },
				],
			},
			2
		);
		for (const { pos } of live.particles) {
			expect(Math.hypot(pos.x, pos.y, pos.z)).toBeLessThanOrEqual(10.001);
		}
	});

	test("it goes round the hat and keeps its distance", () => {
		const live = played(
			{
				emitters: [burst(1)],
				initializers: [
					{
						"offset max": [12, 0, 0],
						"offset min": [12, 0, 0],
						op: "Position Modify Offset Random",
					},
				],
				operators: [
					{
						op: "Movement Rotate Particle Around Axis",
						"Rotation Axis": [0, 0, 1],
						"Rotation Rate": 90,
					},
				],
			},
			1
		);
		const at = live.particles[0]?.pos ?? vec();
		expect(at.x).toBeCloseTo(0, 3);
		expect(at.y).toBeCloseTo(12, 3);
	});

	test("a lock carries the particles along when the hat moves", () => {
		const lock = {
			end_fadeout_max: 1,
			end_fadeout_min: 1,
			op: "Movement Lock to Control Point",
			start_fadeout_max: 1,
			start_fadeout_min: 1,
		};
		for (const [operators, goal] of [
			[[lock], 30],
			[[], 0],
		] as const) {
			const play = playEffect(
				effect(system({ emitters: [burst(1)], operators })),
				1
			);
			play.step(hatAt(vec()));
			play.step(hatAt(vec(30, 0, 0), vec()));
			expect(firstOf(play).particles[0]?.pos.x).toBeCloseTo(goal);
		}
	});

	test("a system below hangs on the particles above it", () => {
		const play = playEffect(
			effect(
				system({
					children: [{ delay: 0, system: 1 }],
					emitters: [burst(1)],
					initializers: [
						{
							"offset max": [0, 0, 20],
							"offset min": [0, 0, 20],
							op: "Position Modify Offset Random",
						},
					],
					operators: [
						{
							"# of control points to set": 1,
							"First control point to set": 1,
							op: "Set child control points from particle positions",
						},
					],
				}),
				system({
					emitters: [burst(1)],
					initializers: [
						{ control_point_number: 1, op: "Position Within Sphere Random" },
					],
				})
			),
			1
		);
		play.step(hatAt(vec()));
		expect(firstOf(play, 1).particles[0]?.pos.z).toBeCloseTo(20);
	});
});

describe("looking", () => {
	test("it fades in, stays, and fades out", () => {
		const parts = {
			emitters: [burst(1)],
			initializers: [living(1)],
			operators: [
				{
					end_fade_in_time: 0.2,
					end_fade_out_time: 1,
					op: "Alpha Fade and Decay",
					start_fade_out_time: 0.8,
				},
			],
		};
		const alphaAt = (seconds: number) =>
			played(parts, seconds).particles[0]?.alpha ?? 0;
		expect(alphaAt(2 * STEP)).toBeLessThan(0.1);
		expect(alphaAt(0.5)).toBeCloseTo(1);
		expect(alphaAt(0.95)).toBeLessThan(0.3);
		expect(played(parts, 1.1).particles).toHaveLength(0);
	});

	test("it grows from its size at birth", () => {
		const live = played(
			{
				emitters: [burst(1)],
				initializers: [
					living(1),
					{ op: "Radius Random", radius_max: 4, radius_min: 4 },
				],
				operators: [
					{
						end_time: 0.5,
						op: "Radius Scale",
						radius_end_scale: 3,
						radius_start_scale: 1,
					},
				],
			},
			0.9
		);
		expect(live.particles[0]?.radius).toBeCloseTo(12);
	});

	test("a share of its first life is a share of that life", () => {
		const live = played(
			{
				emitters: [burst(1)],
				initializers: [living(8)],
				operators: [
					{
						"distance maximum": 200,
						op: "Remap Distance to Control Point to Scalar",
						"output field": 1,
						"output is scalar of initial random range": 1,
						"output maximum": 0.5,
						"output minimum": 0.5,
					},
				],
			},
			0.5
		);
		expect(live.particles[0]?.life).toBeCloseTo(4);
	});
});

test("the same effect plays the same way every time", () => {
	const def = effect(
		system({
			emitters: [{ emission_rate: 30, op: "emit_continuously" }],
			forces: [
				{
					"max force": [50, 50, 9],
					"min force": [-50, -50, 0],
					op: "random force",
				},
			],
			initializers: [
				living(1),
				{
					distance_bias: [1, 1, 1],
					distance_max: 20,
					op: "Position Within Sphere Random",
				},
			],
			operators: [MOVE, DECAY],
		})
	);
	const run = (seed: number) => {
		const play = playEffect(def, seed);
		playFor(play, 2);
		return firstOf(play).particles.map(({ pos }) => ({ ...pos }));
	};
	expect(run(3)).toEqual(run(3));
	expect(run(3)).not.toEqual(run(4));
});

test("an operator nobody knows stops the whole effect", () => {
	const unknown = { op: "Remap Speed to Scalar" };
	for (const parts of [
		{ operators: [unknown] },
		{ initializers: [unknown] },
		{ emitters: [unknown] },
		{ forces: [unknown] },
		{ constraints: [unknown] },
	]) {
		expect(() => playEffect(effect(system(parts)), 1)).toThrow(
			"Remap Speed to Scalar"
		);
	}
});
