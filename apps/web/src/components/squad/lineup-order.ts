// Where the home lobby stands its squad: you in the middle of the front
// rank, your party beside you on both sides, the open places at the ends and
// behind. No markup here, so it can be tested on its own.

/** The place in a row of `count` that counts as its middle. */
export function middleSpot(count: number): number {
	return Math.floor((Math.max(1, count) - 1) / 2);
}

/**
 * The same items with the one at `centre` moved to the middle and the others
 * around it in their order: the first to its right, the next to its left,
 * and so on outwards.
 */
export function centreOut<T>(items: readonly T[], centre: number): T[] {
	if (centre < 0 || centre >= items.length) {
		return [...items];
	}
	const middle = middleSpot(items.length);
	const placed: T[] = new Array(items.length);
	placed[middle] = items[centre] as T;
	let right = middle + 1;
	let left = middle - 1;
	let toRight = true;
	for (const [index, item] of items.entries()) {
		if (index === centre) {
			continue;
		}
		const goRight = (toRight && right < items.length) || left < 0;
		if (goRight) {
			placed[right] = item;
			right += 1;
		} else {
			placed[left] = item;
			left -= 1;
		}
		toRight = !toRight;
	}
	return placed;
}

/**
 * The items stood in ranks (lineup-rows.ts), front rank first. `first` is
 * the one the lineup is about (you): it takes the middle of the front rank,
 * the next ones stand beside it, and whoever is left fills the ranks behind,
 * each rank from its middle outwards. The answer is in place order: the
 * front rank left to right, then each rank behind.
 */
export function standInRanks<T>(
	items: readonly T[],
	first: number,
	ranks: readonly number[]
): T[] {
	const queue =
		first > 0 && first < items.length
			? [items[first] as T, ...items.slice(0, first), ...items.slice(first + 1)]
			: [...items];
	const stood: T[] = [];
	let start = 0;
	for (const size of ranks) {
		stood.push(...centreOut(queue.slice(start, start + size), 0));
		start += size;
	}
	return stood;
}
