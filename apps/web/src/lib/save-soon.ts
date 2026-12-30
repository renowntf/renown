// Saves what a player changes on a page. The first change goes to the API in
// the press itself, so it arrives even when the player refreshes or leaves in
// the same moment; the changes right after it wait for a pause and go
// together.

export interface SaveSoon<T> {
	/** The player changed it: saved now, or after the pause. */
	change: (value: T) => void;
	/**
	 * Saves what waits, and answers whether the API took it. With nothing
	 * waiting it is the answer of the save under way, else true.
	 */
	flush: () => Promise<boolean>;
	/** Saves after the pause, never at once. */
	later: (value: T) => void;
}

export function saveSoon<T>({
	gapMs,
	pauseMs,
	send,
}: {
	/** The least time between two saves, unless the page goes away. */
	gapMs: number;
	/** A run of changes is one save, this long after the last one. */
	pauseMs: number;
	/** Sends one value; true when the API took it. */
	send: (value: T) => Promise<boolean>;
}): SaveSoon<T> {
	let waiting: { timer: ReturnType<typeof setTimeout>; value: T } | null = null;
	let underWay: Promise<boolean> | null = null;
	let sentAt = Number.NEGATIVE_INFINITY;

	const sendNow = async (value: T): Promise<boolean> => {
		sentAt = Date.now();
		const sent = send(value);
		underWay = sent;
		try {
			return await sent;
		} finally {
			if (underWay === sent) {
				underWay = null;
			}
		}
	};

	const flush = async (): Promise<boolean> => {
		if (!waiting) {
			return (await underWay) ?? true;
		}
		const { timer, value } = waiting;
		clearTimeout(timer);
		waiting = null;
		return await sendNow(value);
	};

	const later = (value: T) => {
		if (waiting) {
			clearTimeout(waiting.timer);
		}
		const wait = Math.max(pauseMs, sentAt + gapMs - Date.now());
		waiting = { timer: setTimeout(() => void flush(), wait), value };
	};

	const change = (value: T) => {
		if (waiting || Date.now() - sentAt < gapMs) {
			later(value);
		} else {
			void sendNow(value);
		}
	};

	return { change, flush, later };
}
