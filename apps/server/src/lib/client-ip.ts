import { isIP } from "node:net";

import type { AppContext } from "../http";

// The visitor's address, used only as a limiter key (chat lines, event
// streams, xpromo clicks).
//
// It comes from one header that the edge proxy sets itself
// (infra/nginx/snippets/renown-proxy.conf): Nginx writes the address it
// resolved from Cloudflare over whatever the visitor sent. X-Real-IP and
// X-Forwarded-For are never read: Dokploy's Traefik rewrites both to the
// address of Nginx on the Docker bridge, so on prod they are the same for
// every visitor.

/** The header the edge proxy sets to the visitor's address. */
export const CLIENT_IP_HEADER = "x-renown-client-ip";

/** The one limiter key of every request without a valid address header. */
export const UNKNOWN_CLIENT_IP = "unknown";

/**
 * The header value as an address, or null. Only one IPv4 or IPv6 literal
 * passes: no port, no brackets, no list, no host name. An IPv6 zone
 * ("fe80::1%eth0") is refused too: a proxy never reports one. The address
 * is kept as the proxy wrote it, and Nginx writes each address one way.
 */
export function parseClientIp(value: string | undefined): string | null {
	const address = value?.trim() ?? "";
	return isIP(address) !== 0 && !address.includes("%") ? address : null;
}

/**
 * Makes a reader of the visitor's address. A request without a valid header
 * gets the shared key, and the first one is reported through `warn`: once
 * for the life of the reader, not per request. The report never holds the
 * header's value, which an outsider could have written.
 */
export function createClientIp(
	warn: (message: string) => void = (message) => console.warn(message)
): (c: AppContext) => string {
	let warned = false;
	return (c) => {
		const header = c.req.header(CLIENT_IP_HEADER);
		const address = parseClientIp(header);
		if (address) {
			return address;
		}
		if (!warned) {
			warned = true;
			warn(
				`Renown got a request with ${
					header === undefined ? "no" : "an invalid"
				} ${CLIENT_IP_HEADER} header. Requests like it share the limiter key "${UNKNOWN_CLIENT_IP}" until the edge proxy sets the header (infra/nginx/snippets/renown-proxy.conf). This is logged once.`
			);
		}
		return UNKNOWN_CLIENT_IP;
	};
}

/** The visitor's address as the edge proxy reports it: a limiter key. */
export const clientIp = createClientIp();
