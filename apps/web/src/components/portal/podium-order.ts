// First place goes first. Three mercs who come down and are built at the same
// time all stand at the end; one after the other, the winner stands while the
// others are still on their way.
//
// No React, three.js or markup here (podium-order.test.ts).

/** The longest the others wait for the first, in ms: a slow or broken file of
 * his does not keep them away. */
export const FIRST_MS = 3000;

/** Waits until this is over, well or not, and never longer than `longest`. */
function over(work: Promise<unknown>, longest: number): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, longest);
		const end = () => {
			clearTimeout(timer);
			resolve();
		};
		work.then(end, end);
	});
}

/** Does this for the first, then for all the others at once. `go` answers
 * for its own failures. */
export async function firstThenRest<T>(
	items: readonly T[],
	go: (item: T) => Promise<unknown>,
	longest: number = FIRST_MS
): Promise<void> {
	const [first, ...rest] = items;
	if (first === undefined) {
		return;
	}
	await over(go(first), longest);
	await Promise.all(rest.map(go));
}
