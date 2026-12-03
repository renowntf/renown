// Shared by the client components; kept free of zod so it stays out of the
// browser bundle.

export const MAX_MESSAGE_LENGTH = 2000;

export type FeedbackResult =
	| { ok: true }
	| { ok: false; reason: "invalid" | "disabled" | "busy" | "failed" };

export function feedbackErrorText(result: FeedbackResult) {
	if (result.ok) {
		return null;
	}
	if (result.reason === "busy") {
		return "Lots of feedback right now. Please try again in a while.";
	}
	return "That did not go through. Please try again.";
}
