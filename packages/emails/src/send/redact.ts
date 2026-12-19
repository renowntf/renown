// Log hygiene for mail. A log line may name the template and the recipient's
// domain. It never holds the full address, a link, a token, a one-time code
// or the API key.

// A run with no space, quote or angle bracket. An address never spans two.
const WORD = /[^\s<>"']+/g;
const URL_LIKE = /\b(?:https?|ftp):\/\/[^\s"'<>]+/gi;
const LONG_DIGITS = /\b\d{4,}\b/g;
const TOKEN_LIKE = /\b[A-Za-z0-9_-]{24,}\b/g;
const CLOSING_ANGLE = />$/;
const MAX_LOGGED_TEXT = 200;

/**
 * Steam sign-in gives every new account a made-up address,
 * `steam-<SteamID64>@renown.tf` (packages/auth/src/lib/steam-openid.ts), so
 * Polar can name a customer. It is not a mailbox: nothing may be sent to it.
 */
const STEAM_PLACEHOLDER = /^steam-\d+@renown\.tf$/i;

/** "example.org" for "pete@example.org"; "unknown" when there is no domain. */
export function recipientDomain(address: string): string {
	const at = address.lastIndexOf("@");
	if (at < 0) {
		return "unknown";
	}
	const domain = address
		.slice(at + 1)
		.trim()
		.replace(CLOSING_ANGLE, "")
		.toLowerCase();
	return domain || "unknown";
}

/** True for the Steam account placeholder addresses, which are not mailboxes. */
export function isPlaceholderAddress(address: string): boolean {
	return STEAM_PLACEHOLDER.test(address.trim());
}

/**
 * "[address]@example.org" for each "name@example.org" in a word. The domain
 * needs a dot with text on both sides. Split by hand, not by one big regex, so
 * long input stays linear.
 */
function maskAddresses(word: string): string {
	if (!word.includes("@")) {
		return word;
	}
	const parts = word.split("@");
	let i = 0;
	while (i + 1 < parts.length) {
		const domain = parts[i + 1] ?? "";
		if ((parts[i] ?? "") !== "" && domain.slice(1, -1).includes(".")) {
			// The domain part is spent: the next address starts after it.
			parts[i] = "[address]";
			i += 2;
		} else {
			i += 1;
		}
	}
	return parts.join("@");
}

/**
 * Provider error text, safe to log: addresses keep only their domain; links,
 * long numbers (codes) and token-like strings are masked; cut to 200
 * characters.
 */
export function redactText(text: string): string {
	return text
		.replace(WORD, maskAddresses)
		.replace(URL_LIKE, "[link]")
		.replace(LONG_DIGITS, "[number]")
		.replace(TOKEN_LIKE, "[token]")
		.slice(0, MAX_LOGGED_TEXT);
}
