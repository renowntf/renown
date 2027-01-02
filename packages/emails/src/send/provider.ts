// The mail provider: Renown sends through A Major's self-hosted useSend.
//
// One POST per try to `<USESEND_URL>/api/v1/emails` with a Bearer key, a
// 10 s deadline, an Idempotency-Key and both HTML and plain text. Up to 3
// tries: network errors, timeouts, 5xx and 429 are tried again after a
// backoff with jitter (Retry-After wins). Any other status is final, 403
// included (a sender outside the key's domain). A retried timeout cannot send
// twice: every try carries the same Idempotency-Key.
//
// `send` never throws and never logs a secret. Without a key or a sender it
// logs one redacted line and returns, so development works with no setup.
//
// A server takes its provider from `emailProviderFromEnv`: mail is off there
// until EMAIL_ENABLED is "true" and every mail value is usable.

import { providerIdempotencyKey } from "./idempotency";
import { isPlaceholderAddress, recipientDomain, redactText } from "./redact";
import {
	backoffMs,
	defaultSleep,
	isRetryableStatus,
	MAX_ATTEMPTS,
	retryAfterMs,
} from "./retry";

/** A Major's useSend. USESEND_URL overrides it. */
export const USESEND_DEFAULT_URL = "https://send.amajor.ai";
/** Deadline of one request to useSend. */
export const SEND_TIMEOUT_MS = 10_000;

/** The value without trailing slashes. A loop, not a regex: linear. */
function trimTrailingSlashes(value: string): string {
	let end = value.length;
	while (end > 0 && value[end - 1] === "/") {
		end -= 1;
	}
	return value.slice(0, end);
}

export interface OutgoingEmail {
	/**
	 * Extra mail headers, such as `List-Unsubscribe`. Part of the request body,
	 * so a retry under the same idempotency key must carry the same ones.
	 */
	headers?: Readonly<Record<string, string>>;
	html: string;
	/**
	 * A stable description of this one email, the same on every retry, such as
	 * `verify:<userId>:<sha256 of the token>` (see `emailKey`). Never a raw
	 * token, code or link: it is hashed, but it is also the dedupe identity.
	 * Without one, each `send` call gets its own random key (its retries still
	 * share it).
	 */
	idempotencyKey?: string;
	subject: string;
	/** Template id, for logs. */
	template: string;
	text: string;
	to: string;
}

export type SendFailure =
	| "not_configured"
	| "undeliverable"
	| "rejected"
	| "timeout"
	| "unavailable";

export type SendResult =
	| { id: string | null; ok: true }
	| { ok: false; reason: SendFailure; status?: number };

/** Where the provider logs. Fields never hold secrets. */
export interface EmailLogger {
	info: (message: string, fields: Record<string, unknown>) => void;
	warn: (message: string, fields: Record<string, unknown>) => void;
}

export interface EmailProviderOptions {
	/** USESEND_API_KEY. Empty: nothing is sent. */
	apiKey: string | null | undefined;
	fetch?: typeof fetch;
	/** EMAIL_FROM, "Renown <no-reply@renown.tf>". Empty: nothing is sent. */
	from: string | null | undefined;
	logger?: EmailLogger;
	random?: () => number;
	/** EMAIL_REPLY_TO; sent as the reply-to address when set. */
	replyTo?: string | null;
	sleep?: (ms: number) => Promise<void>;
	timeoutMs?: number;
	/** USESEND_URL, the useSend origin. */
	url?: string | null;
}

export interface EmailProvider {
	/** True when a key and a sender are set. */
	readonly configured: boolean;
	/** Sends one email. Never throws; the result says what happened. */
	send: (email: OutgoingEmail) => Promise<SendResult>;
}

const consoleLogger: EmailLogger = {
	info: (message, fields) => console.info(`[email] ${message}`, fields),
	warn: (message, fields) => console.warn(`[email] ${message}`, fields),
};

/** A logger that can never break a send: its own errors are dropped. */
function safeLogger(logger: EmailLogger): EmailLogger {
	const guard =
		(write: EmailLogger["info"]): EmailLogger["info"] =>
		(message, fields) => {
			try {
				write(message, fields);
			} catch {
				// Logging is best effort; the send result still comes back.
			}
		};
	return { info: guard(logger.info), warn: guard(logger.warn) };
}

interface LogFields extends Record<string, unknown> {
	recipientDomain: string;
	template: string;
}

type Attempt =
	| { done: SendResult }
	| { retry: SendResult; retryAfter: number | null };

function endpointOf(url: string | null | undefined): string {
	const origin = trimTrailingSlashes(url || USESEND_DEFAULT_URL);
	return `${origin}/api/v1/emails`;
}

function requestBody(
	from: string,
	replyTo: string | null | undefined,
	email: OutgoingEmail
): string {
	return JSON.stringify({
		from,
		html: email.html,
		subject: email.subject,
		text: email.text,
		to: [email.to],
		...(email.headers ? { headers: email.headers } : {}),
		...(replyTo ? { replyTo } : {}),
	});
}

async function messageId(response: Response): Promise<string | null> {
	try {
		const data = (await response.json()) as { emailId?: unknown; id?: unknown };
		const id = data.emailId ?? data.id;
		return typeof id === "string" ? id : null;
	} catch {
		return null;
	}
}

async function errorText(response: Response): Promise<string> {
	try {
		return redactText(await response.text());
	} catch {
		return "";
	}
}

function isTimeout(error: unknown): boolean {
	return (
		error instanceof Error &&
		(error.name === "TimeoutError" || error.name === "AbortError")
	);
}

export function createEmailProvider(
	options: EmailProviderOptions
): EmailProvider {
	const logger = safeLogger(options.logger ?? consoleLogger);
	const fetchImpl = options.fetch ?? fetch;
	const sleep = options.sleep ?? defaultSleep;
	const timeoutMs = options.timeoutMs ?? SEND_TIMEOUT_MS;
	const { apiKey, from } = options;
	const endpoint = endpointOf(options.url);

	async function tryOnce(
		request: RequestInit,
		fields: LogFields,
		attempt: number
	): Promise<Attempt> {
		try {
			const response = await fetchImpl(endpoint, {
				...request,
				signal: AbortSignal.timeout(timeoutMs),
			});
			if (response.ok) {
				return { done: { id: await messageId(response), ok: true } };
			}
			logger.warn("email provider refused the send", {
				...fields,
				attempt,
				error: await errorText(response),
				status: response.status,
			});
			if (!isRetryableStatus(response.status)) {
				return {
					done: { ok: false, reason: "rejected", status: response.status },
				};
			}
			return {
				retry: { ok: false, reason: "unavailable", status: response.status },
				retryAfter: retryAfterMs(response.headers.get("retry-after")),
			};
		} catch (error) {
			const timedOut = isTimeout(error);
			logger.warn(timedOut ? "email send timed out" : "email send failed", {
				...fields,
				attempt,
				error: redactText(
					error instanceof Error ? error.message : String(error)
				),
			});
			return {
				retry: { ok: false, reason: timedOut ? "timeout" : "unavailable" },
				retryAfter: null,
			};
		}
	}

	async function tryFrom(
		attempt: number,
		request: RequestInit,
		fields: LogFields
	): Promise<SendResult> {
		const outcome = await tryOnce(request, fields, attempt);
		if ("done" in outcome) {
			return outcome.done;
		}
		if (attempt >= MAX_ATTEMPTS) {
			return outcome.retry;
		}
		await sleep(backoffMs(attempt, outcome.retryAfter, options.random));
		return tryFrom(attempt + 1, request, fields);
	}

	async function send(email: OutgoingEmail): Promise<SendResult> {
		const fields: LogFields = {
			recipientDomain: recipientDomain(email.to),
			template: email.template,
		};
		if (isPlaceholderAddress(email.to)) {
			logger.info("email not sent: placeholder address", fields);
			return { ok: false, reason: "undeliverable" };
		}
		if (!(apiKey && from)) {
			logger.info("email not sent: no provider configured", fields);
			return { ok: false, reason: "not_configured" };
		}
		const request: RequestInit = {
			body: requestBody(from, options.replyTo, email),
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
				"Idempotency-Key": providerIdempotencyKey(
					email.idempotencyKey ?? crypto.randomUUID()
				),
			},
			method: "POST",
		};
		try {
			return await tryFrom(1, request, fields);
		} catch (error) {
			// Only a broken sleep or fetch wrapper can land here; still never throw.
			logger.warn("email send crashed", {
				...fields,
				error: redactText(String(error)),
			});
			return { ok: false, reason: "unavailable" };
		}
	}

	return { configured: Boolean(apiKey && from), send };
}

const ADDRESS = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

/** True for "merc@example.com" and, as a sender, "Name <merc@example.com>". */
function isSender(value: string): boolean {
	const open = value.indexOf("<");
	if (open === -1) {
		return ADDRESS.test(value);
	}
	return value.endsWith(">") && ADDRESS.test(value.slice(open + 1, -1));
}

/** The key goes to this address, so it has to be https. */
function isHttpsUrl(value: string): boolean {
	return URL.canParse(value) && new URL(value).protocol === "https:";
}

/**
 * The provider a server sends with, from EMAIL_ENABLED, USESEND_API_KEY,
 * EMAIL_FROM and the optional USESEND_URL and EMAIL_REPLY_TO. Anything but
 * the word "true", a missing value or an unusable one gives a provider that
 * sends nothing (`configured` is false). It never throws: a typing error in
 * the mail settings must not stop the server.
 */
export function emailProviderFromEnv(
	env: Readonly<Record<string, string | undefined>> = process.env,
	overrides: Partial<EmailProviderOptions> = {}
): EmailProvider {
	const value = (name: string) => env[name]?.trim() || null;
	const from = value("EMAIL_FROM");
	const replyTo = value("EMAIL_REPLY_TO");
	const url = value("USESEND_URL");
	const on =
		value("EMAIL_ENABLED") === "true" &&
		from !== null &&
		isSender(from) &&
		(replyTo === null || ADDRESS.test(replyTo)) &&
		(url === null || isHttpsUrl(url));
	return createEmailProvider({
		apiKey: on ? value("USESEND_API_KEY") : null,
		from,
		replyTo,
		url,
		...overrides,
	});
}
