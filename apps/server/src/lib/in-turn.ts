/** The last job under each key. */
const last = new Map<string, Promise<void>>();

/** Runs one job at a time per key, in the order they came. */
export async function inTurn<T>(
	key: string,
	job: () => Promise<T>
): Promise<T> {
	const mine = (last.get(key) ?? Promise.resolve()).then(job);
	const done = mine.then(
		() => undefined,
		() => undefined
	);
	last.set(key, done);
	try {
		return await mine;
	} finally {
		if (last.get(key) === done) {
			last.delete(key);
		}
	}
}
