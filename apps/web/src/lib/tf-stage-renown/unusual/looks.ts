// What changes how a particle looks while it lives, by TF2's names: fades,
// growth, colour and the oscillators.

import { num, type Step, vecOf } from "./effect";
import {
	ageOf,
	type Live,
	lived,
	type Particle,
	pointOf,
	radians,
	removeAt,
	setField,
} from "./live";
import {
	clamp01,
	curve,
	keptRandom,
	lerp,
	part,
	randomBetween,
	spline,
	type Vec,
} from "./math";

type Look = (live: Live, dt: number) => void;

/** How long a fade takes for one particle. */
function fadeTime(step: Step, name: "in" | "out", salt: number) {
	const low = num(step, `fade ${name} time min`);
	const high = num(step, `fade ${name} time max`);
	const power = num(step, `fade ${name} time exponent`) || 1;
	return ({ id }: Particle) =>
		randomBetween(keptRandom(id, salt), low, high, power);
}

function fadeIn(step: Step, salt: number): Look {
	const time = fadeTime(step, "in", salt);
	const share = num(step, "proportional 0/1") !== 0;
	return (live, dt) => {
		for (const particle of live.particles) {
			const lasts = time(particle) * (share ? particle.life : 1);
			const age = ageOf(live, particle);
			// Written once more when it is over, so it ends at full.
			if (lasts > 0 && age - dt < lasts) {
				particle.alpha =
					particle.start.alpha * spline(clamp01(age / lasts));
			}
		}
	};
}

function fadeOut(step: Step, salt: number): Look {
	const time = fadeTime(step, "out", salt);
	const share = num(step, "proportional 0/1") !== 0;
	const amount = num(step, "fade bias");
	const ease = num(step, "ease in and out") !== 0;
	return (live) => {
		for (const particle of live.particles) {
			const lasts = time(particle) * (share ? particle.life : 1);
			const left = particle.life - ageOf(live, particle);
			if (lasts > 0 && left < lasts) {
				const gone = curve(clamp01(1 - left / lasts), amount, ease);
				particle.alpha = particle.start.alpha * (1 - gone);
			}
		}
	};
}

function fadeAndDecay(step: Step): Look {
	const [first, last] = [num(step, "start_alpha"), num(step, "end_alpha")];
	const inFrom = num(step, "start_fade_in_time");
	const inTo = num(step, "end_fade_in_time");
	const outFrom = num(step, "start_fade_out_time");
	const outTo = num(step, "end_fade_out_time");
	return (live, dt) => {
		for (let index = live.particles.length - 1; index >= 0; index -= 1) {
			const particle = live.particles[index];
			if (!particle) {
				continue;
			}
			const life = lived(live, particle);
			if (life >= 1) {
				removeAt(live, index);
				continue;
			}
			const before = life - dt / particle.life;
			const { alpha } = particle.start;
			if (life > outFrom) {
				const gone = spline(part(life, outFrom, outTo));
				particle.alpha = alpha * lerp(1, last, gone);
			} else if (before < inTo) {
				const come = spline(part(life, inFrom, inTo));
				particle.alpha = alpha * lerp(first, 1, come);
			}
		}
	};
}

/** Runs `write` with the part of the way from `from` to `to` (shares of a
 * life), and once more when it is over. */
function during(
	from: number,
	to: number,
	write: (particle: Particle, way: number) => void
): Look {
	return (live, dt) => {
		for (const particle of live.particles) {
			const life = lived(live, particle);
			const before = life - dt / (particle.life || 1);
			if (life >= from && before < to) {
				write(particle, part(life, from, to));
			}
		}
	};
}

function radiusScale(step: Step): Look {
	const first = num(step, "radius_start_scale");
	const last = num(step, "radius_end_scale");
	const amount = num(step, "scale_bias");
	const ease = num(step, "ease_in_and_out") !== 0;
	return during(
		num(step, "start_time"),
		num(step, "end_time"),
		(particle, way) => {
			particle.radius =
				particle.start.radius * lerp(first, last, curve(way, amount, ease));
		}
	);
}

function colorFade(step: Step): Look {
	const goal = vecOf(step, "color_fade");
	const ease = num(step, "ease_in_and_out") !== 0;
	return during(
		num(step, "fade_start_time"),
		num(step, "fade_end_time"),
		(particle, way) => {
			const mix = ease ? spline(way) : way;
			const { start } = particle;
			particle.red = lerp(start.red, goal.x / 255, mix);
			particle.green = lerp(start.green, goal.y / 255, mix);
			particle.blue = lerp(start.blue, goal.z / 255, mix);
		}
	);
}

/** The timing both oscillators share. */
function waves(step: Step, salt: number) {
	const byLife = num(step, "proportional 0/1") !== 0;
	const lifeLimits = num(step, "start/end proportional") !== 0;
	const amount = num(step, "oscillation multiplier");
	const phase = num(step, "oscillation start phase");
	const limit = (name: "end" | "start", { id }: Particle, more: number) =>
		lerp(
			num(step, `${name} time min`),
			num(step, `${name} time max`),
			keptRandom(id, salt + more)
		);
	return {
		/** Whether it works on this particle now. */
		active(live: Live, particle: Particle): boolean {
			const now = lifeLimits ? lived(live, particle) : ageOf(live, particle);
			return (
				now >= limit("start", particle, 8) && now < limit("end", particle, 9)
			);
		},
		/** From -1 to 1, for a frequency. */
		at(live: Live, particle: Particle, frequency: number): number {
			const clock = byLife ? lived(live, particle) : live.time;
			return Math.sin(Math.PI * (amount * frequency * clock + phase));
		},
	};
}

function oscillateScalar(step: Step, salt: number): Look {
	const field = num(step, "oscillation field");
	const wave = waves(step, salt);
	const between = (name: "frequency" | "rate", id: number, more: number) =>
		lerp(
			num(step, `oscillation ${name} min`),
			num(step, `oscillation ${name} max`),
			keptRandom(id, salt + more)
		);
	return (live, dt) => {
		for (const particle of live.particles) {
			if (!wave.active(live, particle)) {
				continue;
			}
			const { id } = particle;
			const swing = wave.at(live, particle, between("frequency", id, 0));
			const change = between("rate", id, 1) * dt * swing;
			setField(particle, field, (now) => now + change);
		}
	};
}

function oscillateVector(step: Step, salt: number): Look {
	const field = num(step, "oscillation field");
	const wave = waves(step, salt);
	const [slow, fast] = [
		vecOf(step, "oscillation frequency min"),
		vecOf(step, "oscillation frequency max"),
	];
	const [low, high] = [
		vecOf(step, "oscillation rate min"),
		vecOf(step, "oscillation rate max"),
	];
	const axes = (["x", "y", "z"] as const).filter(
		(axis) => low[axis] !== 0 || high[axis] !== 0
	);
	const write = (particle: Particle, axis: keyof Vec, change: number) => {
		if (field === 0) {
			particle.pos[axis] += change;
		} else if (field === 4 && axis === "x") {
			particle.roll += radians(change);
		} else if (field === 6) {
			const color = ({ x: "red", y: "green", z: "blue" } as const)[axis];
			particle[color] = clamp01(particle[color] + change);
		}
	};
	return (live, dt) => {
		for (const particle of live.particles) {
			if (!wave.active(live, particle)) {
				continue;
			}
			for (const axis of axes) {
				const more = ({ x: 0, y: 1, z: 2 } as const)[axis];
				const { id } = particle;
				const frequency = lerp(
					slow[axis],
					fast[axis],
					keptRandom(id, salt + more)
				);
				const rate = lerp(
					low[axis],
					high[axis],
					keptRandom(id, salt + 3 + more)
				);
				const swing = wave.at(live, particle, frequency);
				write(particle, axis, rate * dt * swing);
			}
		}
	};
}

/** What a field was at birth, for an output that scales it. */
function bornWith(particle: Particle, field: number): number {
	const { start } = particle;
	return (
		{ 1: start.life, 3: start.radius, 7: start.alpha, 10: start.trail }[
			field
		] ?? 1
	);
}

function distanceToField(step: Step): Look {
	const index = num(step, "control point");
	const field = num(step, "output field");
	const scales = num(step, "output is scalar of initial random range") !== 0;
	const [near, far] = [
		num(step, "distance minimum"),
		num(step, "distance maximum"),
	];
	const [low, high] = [
		num(step, "output minimum"),
		num(step, "output maximum"),
	];
	return (live) => {
		const { at } = pointOf(live, index);
		for (const particle of live.particles) {
			const { pos } = particle;
			const away = Math.hypot(pos.x - at.x, pos.y - at.y, pos.z - at.z);
			const value = lerp(low, high, part(away, near, far));
			setField(particle, field, () =>
				scales ? value * bornWith(particle, field) : value
			);
		}
	};
}

export const LOOKS: Readonly<
	Record<string, (step: Step, salt: number) => Look>
> = {
	"Alpha Fade and Decay": fadeAndDecay,
	"Alpha Fade In Random": fadeIn,
	"Alpha Fade Out Random": fadeOut,
	"Color Fade": colorFade,
	"Oscillate Scalar": oscillateScalar,
	"Oscillate Vector": oscillateVector,
	"Radius Scale": radiusScale,
	"Remap Distance to Control Point to Scalar": distanceToField,
};
