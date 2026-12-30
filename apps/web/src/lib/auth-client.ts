import { polarClient } from "@polar-sh/better-auth/client";
import { env } from "@renown/env/web";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { withEarlySession } from "./early-session";
import { patientFetch } from "./patient-fetch";

function getServerUrl(url: string) {
	const processEnv = (
		globalThis as {
			process?: { env?: Record<string, string | undefined> };
		}
	).process?.env;
	if (typeof window === "undefined" && processEnv?.SERVER_URL) {
		return processEnv.SERVER_URL.endsWith("/")
			? processEnv.SERVER_URL.slice(0, -1)
			: processEnv.SERVER_URL;
	}

	const normalized = url.endsWith("/") ? url.slice(0, -1) : url;

	if (!normalized.startsWith("/")) {
		return normalized;
	}

	if (typeof window !== "undefined") {
		return `${window.location.origin}${normalized}`;
	}

	const vercelUrl =
		processEnv?.VERCEL_ENV === "production"
			? (processEnv?.VERCEL_PROJECT_PRODUCTION_URL ?? processEnv?.VERCEL_URL)
			: (processEnv?.VERCEL_URL ?? processEnv?.VERCEL_PROJECT_PRODUCTION_URL);
	if (vercelUrl) {
		const origin = vercelUrl.startsWith("http")
			? vercelUrl
			: `https://${vercelUrl}`;
		return `${origin}${normalized}`;
	}

	return `http://localhost:3000${normalized}`;
}
/**
 * The auth client. Its reads go through patientFetch (8 s a try, three
 * tries), so the session check behind "Checking Steam" always ends: in a
 * session, a guest, or an error the masthead offers to retry. The first ask
 * takes the answer the page's head already asked for (early-session.ts).
 * `fetchImpl` is for tests.
 */
export function makeAuthClient(
	fetchImpl = patientFetch({
		fetch: withEarlySession((input, init) => globalThis.fetch(input, init)),
	})
) {
	return createAuthClient({
		// better-auth derives its route-matching base from this URL's path, so the
		// public auth path must equal the server-side mount (/api/auth everywhere)
		baseURL: new URL(
			"/api/auth",
			getServerUrl(env.NEXT_PUBLIC_SERVER_URL)
		).toString(),
		fetchOptions: { customFetchImpl: fetchImpl },
		plugins: [
			polarClient(),
			// The merc's own time zone, null for Auto (packages/auth user-fields).
			inferAdditionalFields({
				user: { timeZone: { required: false, type: "string" } },
			}),
		],
	});
}

export const authClient = makeAuthClient();
