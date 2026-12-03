/**
 * Whether something worked out at `at` can still be used at `now`: less than
 * `ttlMs` old, and not from the future. A clock that went back (a test, or
 * a host clock stepped back) makes it stale, so it is worked out again.
 */
export function isFresh(at: number, now: number, ttlMs: number): boolean {
	return now >= at && now - at < ttlMs;
}
