import { HTTPClient, Polar, type SDKOptions } from "@polar-sh/sdk";

import { acceptSavedCustomerUpdates } from "./polar-customer-update";
import { keepSignUpsOpen } from "./polar-sign-up";

// The Polar API version every request is pinned to (renowntf/renown#176).
// A request without a Polar-Version header follows Polar's current version,
// and that moves to 2027-01 on 11 January 2027 with breaking changes to
// checkout and customers. Move this only together with an SDK upgrade, and
// set any Polar webhook endpoint for Renown to the same version.
export const POLAR_API_VERSION = "2026-10";

// The SDK waits forever without a limit. Sign-ups wait less (polar-sign-up.ts).
const TIMEOUT_MS = 10_000;

// The 0.x SDK sends no version header, so a hook adds it to every request.
function pinnedHttpClient(): HTTPClient {
	return new HTTPClient().addHook("beforeRequest", (request) => {
		const pinned = new Request(request);
		pinned.headers.set("Polar-Version", POLAR_API_VERSION);
		return pinned;
	});
}

// The only way Renown makes a Polar client (polar-client.test.ts checks it).
export function createPolarClient(
	options: Omit<SDKOptions, "httpClient">
): Polar {
	return keepSignUpsOpen(
		acceptSavedCustomerUpdates(
			new Polar({
				timeoutMs: TIMEOUT_MS,
				...options,
				httpClient: pinnedHttpClient(),
			})
		)
	);
}
