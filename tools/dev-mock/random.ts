// Seeded randomness for the mock API's example data: the same seed gives the
// same example world on every start. Each part of the mock keeps the
// generator it was written with, so its example data never shifts: they are
// all here, named by algorithm.

/** The 32-bit FNV-1a hash of a text, as an unsigned number. */
export function fnv1a(text: string): number {
	let value = 2_166_136_261;
	for (let index = 0; index < text.length; index++) {
		value ^= text.charCodeAt(index);
		value = Math.imul(value, 16_777_619);
	}
	return value >>> 0;
}

/** Xorshift numbers seeded with the hash of a text, in steps of 1/10000. */
export function xorshift(text: string): () => number {
	let state = fnv1a(text);
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return ((state >>> 0) % 10_000) / 10_000;
	};
}

/** Mulberry32 numbers seeded with the hash of a text. */
export function mulberry32(text: string): () => number {
	let seed = fnv1a(text);
	return () => {
		seed = (seed + 0x6d2b79f5) >>> 0;
		let t = seed;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** Park-Miller (minimal standard) numbers. */
export function parkMiller(seed: number): () => number {
	let state = seed % 2_147_483_647;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
}

/** A 32-bit linear congruential generator (Numerical Recipes constants). */
export function lcg32(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 4_294_967_296;
	};
}

/** The small 9301 / 49297 / 233280 linear congruential generator. */
export function lcgSmall(seed: number): () => number {
	let state = seed * 9301 + 49_297;
	return () => {
		state = (state * 9301 + 49_297) % 233_280;
		return state / 233_280;
	};
}

/** One entry of a list, picked with the given random numbers. */
export function choose<T>(random: () => number, list: readonly T[]): T {
	return list[Math.floor(random() * list.length)] as T;
}

/** A shuffled copy of a list (Fisher-Yates). */
export function shuffled<T>(random: () => number, list: readonly T[]): T[] {
	const copy = [...list];
	for (let index = copy.length - 1; index > 0; index--) {
		const other = Math.floor(random() * (index + 1));
		[copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
	}
	return copy;
}
