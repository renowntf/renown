// A small fixed-window limiter per key for the trace routes: site errors and
// reports come from anyone, so one page in a loop or one script cannot fill
// the store. It forgets everyone when it holds too many keys.

const MEMORY = 20_000;

export function createLimiter(limit: number, windowMs: number) {
	const hits = new Map<string, number[]>();
	return {
		/** Counts one hit. False when the key went over its limit. */
		allow(key: string, now: number): boolean {
			const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
			if (recent.length >= limit) {
				hits.set(key, recent);
				return false;
			}
			if (hits.size >= MEMORY) {
				hits.clear();
			}
			hits.set(key, [...recent, now]);
			return true;
		},
		clear(): void {
			hits.clear();
		},
	};
}
