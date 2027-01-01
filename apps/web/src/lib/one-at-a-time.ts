// A value that is sent on every change, like your side of a live trade: two
// requests on the way at once can arrive in the wrong order, and the older one
// would win. So one goes at a time, and then only the newest.

/** Runs `send` for one value at a time. Of the values given meanwhile only the
 * newest is sent after it. The promise ends when nothing is left to send. */
export function oneAtATime<T>(send: (value: T) => Promise<unknown>) {
	let next: { value: T } | null = null;
	let running: Promise<void> | null = null;

	async function sendAll(): Promise<void> {
		try {
			while (next) {
				const { value } = next;
				next = null;
				// biome-ignore lint/performance/noAwaitInLoops: one after the other is the point.
				await send(value);
			}
		} finally {
			running = null;
		}
	}

	return (value: T): Promise<void> => {
		next = { value };
		running ??= sendAll();
		return running;
	};
}
