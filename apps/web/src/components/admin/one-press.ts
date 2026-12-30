// A button of a list acts once however often it is pressed, and the list is
// read again after it, also when the answer was no: another staff member may
// have done it first, and the row is then out of date. No markup.

import type { ChatResult } from "../chat/chat-api";

interface Press<T> {
	/** Said when it worked; the refusal's own words otherwise. */
	done: string;
	/** Reads the list again. `data` is what the action answered, null after a
	 * refusal. */
	read: (data: T | null) => unknown;
	say: (words: string) => void;
}

export type RunPress = <T>(
	action: () => Promise<ChatResult<T>>,
	press: Press<T>
) => Promise<void>;

/** Runs one action at a time. A press while one runs does nothing, so the page
 * switches the buttons off meanwhile: `onBusy` says from when until when. */
export function onePress(onBusy: (isBusy: boolean) => void): RunPress {
	let isRunning = false;
	return async (action, { done, read, say }) => {
		if (isRunning) {
			return;
		}
		isRunning = true;
		onBusy(true);
		try {
			const answer = await action();
			say(answer.ok ? done : answer.error);
			await read(answer.ok ? answer.data : null);
		} finally {
			isRunning = false;
			onBusy(false);
		}
	};
}
