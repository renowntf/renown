import { type EmailProvider, emailProviderFromEnv } from "@renown/emails/send";
import { env } from "@renown/env/server";

// The mail a player chooses to get (the monthly report). It is off until
// EMAIL_ENABLED is "true" and USESEND_API_KEY and EMAIL_FROM are set and
// usable. Off, the setting's routes answer 404, the site shows no switch and
// nothing is sent, so a server without them behaves as before. Account mail
// has the same rule (packages/auth).

export interface MailEnv {
	BETTER_AUTH_SECRET?: string | undefined;
	BETTER_AUTH_URL?: string | undefined;
	EMAIL_ENABLED?: string | undefined;
	EMAIL_FROM?: string | undefined;
	EMAIL_REPLY_TO?: string | undefined;
	RENOWN_WEB_URL?: string | undefined;
	USESEND_API_KEY?: string | undefined;
	USESEND_URL?: string | undefined;
}

export interface MailConfig {
	/** This API's public address: the unsubscribe links lead here. */
	apiUrl: string;
	provider: EmailProvider;
	/** Signs the unsubscribe links. */
	secret: string;
	siteUrl: string;
}

export function mailConfig(source: MailEnv = env): MailConfig | null {
	const provider = emailProviderFromEnv({
		EMAIL_ENABLED: source.EMAIL_ENABLED,
		EMAIL_FROM: source.EMAIL_FROM,
		EMAIL_REPLY_TO: source.EMAIL_REPLY_TO,
		USESEND_API_KEY: source.USESEND_API_KEY,
		USESEND_URL: source.USESEND_URL,
	});
	const apiUrl = source.BETTER_AUTH_URL;
	const secret = source.BETTER_AUTH_SECRET;
	const siteUrl = source.RENOWN_WEB_URL;
	return provider.configured && apiUrl && secret && siteUrl
		? { apiUrl, provider, secret, siteUrl }
		: null;
}

/**
 * The key an unsubscribe link is checked with. It is there while mail is off
 * too: a link in a mail that was sent works for as long as the mail is kept.
 */
export function unsubscribeSecret(source: MailEnv = env): string | null {
	return source.BETTER_AUTH_SECRET || null;
}
