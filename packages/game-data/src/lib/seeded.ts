// Seeded randomness: the same text always gives the same numbers, so the
// API, the site and the tests draw the same rotation, the same surges and
// the same contracts. Keep this file the same in both worktrees.

/** FNV-1a: a whole number from a text. */
export function fnv1a(text: string): number {
	let value = 0x81_1c_9d_c5;
	for (let index = 0; index < text.length; index++) {
		value ^= text.charCodeAt(index);
		value = Math.imul(value, 0x01_00_01_93) >>> 0;
	}
	return value >>> 0;
}

/** Mulberry32 seeded with FNV-1a of a text: numbers from 0 to 1. */
export function seededRandom(text: string): () => number {
	let state = fnv1a(text);
	return () => {
		state = (state + 0x6d_2b_79_f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** One entry of a list, drawn with `random`. */
export function chooseWith<T>(random: () => number, list: readonly T[]): T {
	return list[Math.floor(random() * list.length)] as T;
}

/** A shuffled copy of a list (Fisher-Yates), drawn with `random`. */
export function shuffleWith<T>(random: () => number, list: readonly T[]): T[] {
	const copy = [...list];
	for (let index = copy.length - 1; index > 0; index--) {
		const other = Math.floor(random() * (index + 1));
		[copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
	}
	return copy;
}
