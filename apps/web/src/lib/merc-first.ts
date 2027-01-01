// A merc on his way goes before the small 3D pictures. A phone draws one
// thing at a time: what the gold bar in the top bar asks of it is done before
// the merc the player waits for. Its still picture stands there meanwhile.

/** The longest the small pictures wait for a merc, in ms. */
export const LONGEST_MS = 10_000;

const coming = new Set<object>();
let waiting: (() => void)[] = [];

/** Says that a merc is on his way. The answer says that he stands, or that
 * nobody waits for him any more; asked again it does nothing. */
export function mercComing(): () => void {
	const merc = {};
	const arrived = () => {
		clearTimeout(timer);
		coming.delete(merc);
		if (coming.size > 0) {
			return;
		}
		const going = waiting;
		waiting = [];
		for (const go of going) {
			go();
		}
	};
	const timer = setTimeout(arrived, LONGEST_MS);
	coming.add(merc);
	return arrived;
}

/** Waits until no merc is on his way. */
export function mercsIn(): Promise<void> {
	return coming.size === 0
		? Promise.resolve()
		: new Promise((resolve) => {
				waiting.push(resolve);
			});
}
