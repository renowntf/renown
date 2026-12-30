// Requests that ask the same thing at the same moment wait for one answer
// instead of each working it out. Nothing is kept: once the answer is there,
// or has failed, the next request works it out again.

export interface InFlight<T> {
	/** Lets no later request join what is running now. */
	forget(): void;
	/** The answer being worked out for this key, or a new one. */
	share(key: string, build: () => Promise<T>): Promise<T>;
}

/** Shares work in flight, by key. */
export function inFlight<T>(): InFlight<T> {
	const running = new Map<string, Promise<T>>();
	return {
		forget() {
			running.clear();
		},
		share(key, build) {
			const found = running.get(key);
			if (found) {
				return found;
			}
			const started = build().finally(() => {
				// After `forget` a newer build can hold the key.
				if (running.get(key) === started) {
					running.delete(key);
				}
			});
			running.set(key, started);
			return started;
		},
	};
}
