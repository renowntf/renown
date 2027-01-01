// Who of a squad stands when, as the mercs become ready (lineup-stage.ts).
// An empty stage fills merc by merc: the first does not wait for the last.
// A squad that stands already changes in one go, unless everyone in it stays.
//
// No React, three.js or markup here (lineup-stage-arrive.test.ts).

export interface Arrivals<F, M> {
	/** The merc already built for a figure, null when there is none. Asked
	 * for each figure in turn, before anything is built. */
	kept: (figure: F) => Promise<M> | null;
	/** Builds a figure's merc; null when that did not work. */
	make: (figure: F) => Promise<M | null>;
	/** Whether the ready ones may stand while the others are on their way.
	 * Asked once, when `kept` has answered for everyone. */
	oneByOne: () => boolean;
	/** True once nobody waits for these mercs. */
	stale: () => boolean;
	/** Stands the ready ones up: a merc for each figure, or null. */
	stand: (mercs: readonly (M | null)[]) => void;
}

/** Readies every figure's merc and answers them all, for the caller to stand
 * up. `stand` is called for those who are ready before the last one. */
export async function arrive<F, M>(
	figures: readonly F[],
	{ kept, make, oneByOne, stale, stand }: Arrivals<F, M>
): Promise<readonly (M | null)[]> {
	const mercs: (M | null)[] = figures.map(() => null);
	const here = figures.map(kept);
	const some = oneByOne();
	let left = here.filter((merc) => merc === null).length;
	// They stand already: nobody new is shown without them.
	const staying = Promise.all(
		here.map(async (merc, index) => {
			mercs[index] = await merc;
		})
	);
	await Promise.all(
		figures.map(async (figure, index) => {
			if (here[index]) {
				return;
			}
			const made = await make(figure);
			await staying;
			mercs[index] = made;
			left -= 1;
			if (made && left > 0 && some && !stale()) {
				stand(mercs);
			}
		})
	);
	await staying;
	return mercs;
}
