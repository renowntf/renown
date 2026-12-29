import type { RedactConfig } from "evlog";

// What a secret looks like inside a text: a header line, a "token=..." pair, a
// login in an address. The trace scrubber (trace-model.ts) and the server's
// own log lines (index.ts) use the same patterns, so a token, a cookie or an
// authorization header is kept in neither.

/** `Authorization: ...` and `Cookie: ...`, to the end of the value or line. */
export const SECRET_HEADER =
	/\b((?:proxy-authorization|authorization|set-cookie|cookie|x-api-key)\\?["']?\s*[:=]\s*)(?:\\?"[^"\r\n]*"|'[^'\r\n]*'|[^\r\n]+)/gi;
/** `token=...`, `"accessToken":"..."`, `password: ...`. Six characters and
 * up, so "Unexpected token: <" stays readable. */
export const SECRET_PAIR =
	/((?:token|secret|passwd|password|api[-_]?key)\\?["']?\s*[:=]\s*)(?:\\?"[^"\r\n]*"|'[^'\r\n]*'|[^\s"'&,;]{6,})/gi;
/** The login of an address: `mongodb://user:password@host`. */
export const URL_LOGIN = /(:\/\/)[^\s/@:]*:[^\s/@]+@/g;
/** A secret in an address's query. */
export const SECRET_PARAM =
	/([?&](?:token|key|api_key|apikey|secret|password|ticket|code|state|session)=)[^&#\s"']+/gi;

/**
 * The redaction of every line the server logs. Request ids are UUIDs: the
 * card-number builtin masks ones whose first 16 hex digits are all numbers,
 * which breaks trace search, so it is left out.
 */
export const LOG_REDACT: RedactConfig = {
	builtins: ["email", "ipv4", "phone", "jwt", "bearer", "iban"],
	// A name without a dot is that key at any depth, in any case.
	paths: [
		"accessToken",
		"apiKey",
		"api_key",
		"authorization",
		"clientSecret",
		"cookie",
		"idToken",
		"ipAddress",
		"password",
		"refreshToken",
		"secret",
		"sessionToken",
		"set-cookie",
		"token",
		"x-api-key",
	],
	patterns: [SECRET_HEADER, SECRET_PAIR, URL_LOGIN, SECRET_PARAM],
};
