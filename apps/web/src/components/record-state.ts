// Whether the visitor's own record is on screen yet. Until it is, the snapshot
// holds the built-in defaults, whose zeros are nobody's progress.

/** "offline": nothing gets through. "error": the API gave no record. */
export type RecordState = "error" | "loading" | "offline" | "ready";

export interface PortalRecord {
	/** Asks the API again after a failure. */
	retry: () => void;
	state: RecordState;
}

export function recordState(
	ready: boolean,
	load: { failed: boolean; online: boolean }
): RecordState {
	if (ready) {
		return "ready";
	}
	if (!load.online) {
		return "offline";
	}
	return load.failed ? "error" : "loading";
}

/**
 * True when the snapshot on screen is this visitor's own record: not the
 * built-in defaults, and not the answer for whoever was here before the
 * session changed. `userId` is null for a guest.
 */
export function isOwnRecord({
	authPending,
	recordFor,
	userId,
}: {
	authPending: boolean;
	/** Whose record the snapshot holds; undefined while it holds none. */
	recordFor: string | null | undefined;
	userId: string | null;
}): boolean {
	return !authPending && recordFor !== undefined && recordFor === userId;
}

/** What the screens get: the state of the record, and another try. */
export function portalRecord(
	ready: boolean,
	load: { failed: boolean; online: boolean; retry: () => void }
): PortalRecord {
	return { retry: load.retry, state: recordState(ready, load) };
}

/** True when the record did not load, and only another try can bring it. */
export function recordFailed(state: RecordState): boolean {
	return state === "error" || state === "offline";
}
