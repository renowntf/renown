// A save whose answer got lost: the connection dropped, or something in front
// of the API answered in its place. The change may be saved all the same, so
// the page reads what is set now before it says anything. No markup.

/** Waits before each read. The save may still be under way after the first. */
const READ_AFTER_MS = [0, 2000, 5000];

export const NOT_KNOWN =
	"No answer came back, so it is not known if this was saved. Look at what is set now before you save again.";

export type SaveAnswer<T> =
	| { data: T }
	| {
			/** What is set now, read after the answer got lost; null when that did
			 * not answer either, or when the API itself refused. */
			now: T | null;
			problem: string;
			/** The API's refusal; 0 when its answer got lost. */
			status: number;
	  };

const wait = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

/** The API's answer, or null when it got lost on the way. */
async function answerOf<T>(
	send: () => Promise<Response>,
	parse: (body: unknown) => T | null,
	refused: string
): Promise<SaveAnswer<T> | null> {
	try {
		const response = await send();
		const body: unknown = await response.json().catch(() => null);
		if (response.ok) {
			const data = parse(body);
			return data === null ? null : { data };
		}
		const error = (body as { error?: unknown } | null)?.error;
		if (typeof error === "string") {
			return { now: null, problem: error, status: response.status };
		}
		// A server error without the API's words is not the API's own.
		return response.status >= 500
			? null
			: { now: null, problem: refused, status: response.status };
	} catch {
		return null;
	}
}

/**
 * Sends a save and says how it went. When no answer comes, it reads what is
 * set and takes the save as done once `landed` says so.
 */
export async function saveForSure<T>({
	landed,
	parse,
	read,
	refused,
	send,
	sleep = wait,
}: {
	landed: (now: T) => boolean;
	parse: (body: unknown) => T | null;
	read: () => Promise<T | null>;
	/** Said when the API refuses without a reason. */
	refused: string;
	send: () => Promise<Response>;
	sleep?: (ms: number) => Promise<void>;
}): Promise<SaveAnswer<T>> {
	const answer = await answerOf(send, parse, refused);
	if (answer) {
		return answer;
	}
	let now: T | null = null;
	for (const ms of READ_AFTER_MS) {
		await sleep(ms);
		now = (await read()) ?? now;
		if (now !== null && landed(now)) {
			return { data: now };
		}
	}
	return { now, problem: NOT_KNOWN, status: 0 };
}
