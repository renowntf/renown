// Every backpack read the API makes waits its turn here, so a busy hour never
// trips Steam's limits:
// - a budget of STEAM_CALLS_PER_MINUTE calls in any minute, across all mercs;
//   a read over the budget waits in line;
// - after a failed call Steam is left alone for 1, then 5, then 30 minutes,
//   and a good answer ends the back-off. Reads asked for meanwhile are
//   skipped: the caller keeps serving the stored copy.

export const STEAM_CALLS_PER_MINUTE = 60;
export const BACK_OFF_MS = [60_000, 300_000, 1_800_000] as const;
const MINUTE_MS = 60_000;
/** Above this many reads in line, new ones are skipped. */
const LINE_MAX = 2000;

/** What a read answers when Steam was not called. */
export const SKIPPED = "skipped" as const;

interface Job {
	call: () => Promise<boolean>;
	settle: (called: boolean) => void;
}

/** When each call of the last minute was made. */
const calls: number[] = [];
const line: Job[] = [];
const running = new Set<Promise<void>>();
let backOff = { level: 0, until: 0 };
let timer: ReturnType<typeof setTimeout> | null = null;

/** Until when Steam is left alone after a failure; 0 when it is not. */
export function steamBackOffUntil(now: number): number {
	return now < backOff.until ? backOff.until : 0;
}

function noteAnswer(ok: boolean) {
	const now = Date.now();
	if (ok) {
		backOff = { level: 0, until: 0 };
		return;
	}
	// Calls that fail together count as one failure.
	if (now < backOff.until) {
		return;
	}
	const level = Math.min(backOff.level + 1, BACK_OFF_MS.length);
	backOff = { level, until: now + (BACK_OFF_MS[level - 1] ?? 0) };
}

function start(job: Job) {
	const done: Promise<void> = job
		.call()
		.then(noteAnswer, () => noteAnswer(false))
		.finally(() => {
			running.delete(done);
			job.settle(true);
		});
	running.add(done);
}

/** Starts what the budget allows; the rest waits for a timer. */
export function pumpSteamQueue(): void {
	const now = Date.now();
	while (line.length > 0) {
		if (now < backOff.until) {
			for (const job of line.splice(0)) {
				job.settle(false);
			}
			return;
		}
		// A clock that was set back must not keep old calls in the minute.
		while (
			calls.length > 0 &&
			((calls[0] as number) <= now - MINUTE_MS || (calls[0] as number) > now)
		) {
			calls.shift();
		}
		if (calls.length >= STEAM_CALLS_PER_MINUTE) {
			if (!timer) {
				const wait = Math.max(1, (calls[0] as number) + MINUTE_MS - now);
				timer = setTimeout(() => {
					timer = null;
					pumpSteamQueue();
				}, wait);
				timer.unref?.();
			}
			return;
		}
		calls.push(now);
		start(line.shift() as Job);
	}
}

/**
 * Runs one Steam call within the budget. `call` answers whether Steam gave
 * a good answer. Resolves true once it ran, false when it was skipped.
 */
export function throughSteamBudget(
	call: () => Promise<boolean>
): Promise<boolean> {
	if (line.length >= LINE_MAX || Date.now() < backOff.until) {
		return Promise.resolve(false);
	}
	return new Promise<boolean>((resolve) => {
		line.push({ call, settle: resolve });
		pumpSteamQueue();
	});
}

/** Waits until no call is running. For tests. */
export async function settleSteamQueue(): Promise<void> {
	while (running.size > 0) {
		await Promise.all([...running]);
		// Let the callers store what they read.
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

/** Reads waiting in line. For tests. */
export function steamQueueLength(): number {
	return line.length;
}

/** Calls running now. For tests. */
export function steamCallsRunning(): number {
	return running.size;
}

/** Forgets the budget, the line and the back-off. For tests. */
export function forgetSteamQueue(): void {
	calls.length = 0;
	for (const job of line.splice(0)) {
		job.settle(false);
	}
	backOff = { level: 0, until: 0 };
	if (timer) {
		clearTimeout(timer);
		timer = null;
	}
}
