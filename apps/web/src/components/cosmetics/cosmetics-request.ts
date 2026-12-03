// One request to the cosmetics desk of the API. The answer is handed back as
// it came; the parse-*.ts files read it.

import { env } from "@renown/env/web";

/** What came back: the parsed body (null when not JSON) and the status. */
export interface Reply {
	answer: unknown;
	ok: boolean;
	status: number;
}

/** Asks the API once. Null when the request did not get through. */
export async function askCosmetics(
	path: string,
	init?: { body?: unknown; method?: "POST" | "PUT"; signal?: AbortSignal }
): Promise<Reply | null> {
	try {
		const response = await fetch(
			new URL(`/api/renown/cosmetics${path}`, env.NEXT_PUBLIC_SERVER_URL),
			{
				body: init?.body === undefined ? undefined : JSON.stringify(init.body),
				cache: "no-store",
				credentials: "include",
				headers:
					init?.body === undefined
						? undefined
						: { "content-type": "application/json" },
				method: init?.method ?? "GET",
				signal: init?.signal,
			}
		);
		const answer: unknown = await response.json().catch(() => null);
		return { answer, ok: response.ok, status: response.status };
	} catch {
		return null;
	}
}
