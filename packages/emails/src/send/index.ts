// @renown/emails/send: delivery through useSend. Templates stay in the
// package root and import nothing from here.

import type { EmailProvider, OutgoingEmail, SendResult } from "./provider";

export { emailKey, hashForKey, providerIdempotencyKey } from "./idempotency";
export {
	createEmailProvider,
	type EmailLogger,
	type EmailProvider,
	type EmailProviderOptions,
	emailProviderFromEnv,
	type OutgoingEmail,
	SEND_TIMEOUT_MS,
	type SendFailure,
	type SendResult,
	USESEND_DEFAULT_URL,
} from "./provider";
export { isPlaceholderAddress, recipientDomain, redactText } from "./redact";
export {
	backoffMs,
	isRetryableStatus,
	MAX_ATTEMPTS,
	retryAfterMs,
} from "./retry";

/**
 * Starts a send and returns at once, so a sign-up, a reset or a sign-in never
 * waits on mail (or fails because of it). `send` never rejects, so nothing
 * is left unhandled. `onDone` sees the result, for metrics or tests.
 */
export function sendInBackground(
	provider: EmailProvider,
	email: OutgoingEmail,
	onDone?: (result: SendResult) => void
): void {
	provider.send(email).then(onDone, () => undefined);
}
