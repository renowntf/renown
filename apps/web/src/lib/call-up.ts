// Reading the API's answer about a call-up link (renown.tf/join/NAME). Kept
// apart from the fetch so the three outcomes can be tested: a sender, the
// API's own word that nobody has that link, or no usable answer.

export interface CallUpSender {
	name: string;
	number: number;
}

/** The API says outright that nobody has this call-up link. */
export const NO_SUCH_CALL_UP = "missing";

export type CallUpAnswer = CallUpSender | typeof NO_SUCH_CALL_UP | null;

/** The words of the API's 404 for a name or code nobody has. A bare 404
 *  (a missing route, a proxy) is not that, and reads as "cannot say". */
const NOBODY_HAS_IT = "No such call-up";

function parseSender(value: unknown): CallUpSender | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as { name?: unknown; number?: unknown };
	const name =
		typeof answer.name === "string"
			? answer.name
					.replace(/[\u0000-\u001f\u007f]/g, "")
					.trim()
					.slice(0, 64)
			: "";
	const number =
		typeof answer.number === "number" && Number.isInteger(answer.number)
			? answer.number
			: 0;
	return name ? { name, number } : null;
}

export function readCallUpAnswer(status: number, body: unknown): CallUpAnswer {
	if (status === 200) {
		return parseSender(body);
	}
	if (
		status === 404 &&
		body &&
		typeof body === "object" &&
		(body as { error?: unknown }).error === NOBODY_HAS_IT
	) {
		return NO_SUCH_CALL_UP;
	}
	return null;
}
