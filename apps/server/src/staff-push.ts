// The push of a staff change to the game servers. A server that already has
// the newest list asks with ?wait=<seconds>; the answer waits here until a
// change is logged (staff-writes.ts) or the time runs out, so an admin or a
// ban from the staff page is on every server within a second, with no open
// port on the servers. One API process, so an in-memory signal is enough.

/** The longest a game server request is held, in seconds. */
export const STAFF_WAIT_MAX_SECONDS = 25;

let waiters = new Set<() => void>();

/** Wakes every held request: the staff list changed. */
export function announceStaffChange(): void {
	const woken = waiters;
	waiters = new Set();
	for (const wake of woken) {
		wake();
	}
}

/** Resolves on the next change, or after `ms`, whichever comes first. */
export function waitForStaffChange(ms: number): Promise<void> {
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			waiters.delete(done);
			resolve();
		};
		const timer = setTimeout(done, Math.max(0, ms));
		waiters.add(done);
	});
}

/** The wait a request asked for, in seconds: 0 when none, at most 25. */
export function requestedWait(value: string | undefined): number {
	const seconds = Number.parseInt(value ?? "", 10);
	if (!Number.isFinite(seconds) || seconds <= 0) {
		return 0;
	}
	return Math.min(seconds, STAFF_WAIT_MAX_SECONDS);
}
