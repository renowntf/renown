// Server code only. Reading the API from the server, for metadata and share cards. A share card
// must never break a page or hang a crawler, so every read has a short
// timeout and answers null on any failure; the caller falls back to words
// that need no data.

const TIMEOUT_MS = 2500;
/** Crawlers come in bursts; five minutes of cache keeps the API calm. */
const REVALIDATE_SECONDS = 300;

export function apiBase(): string | null {
	return (
		process.env.RENOWN_INTERNAL_API_URL ??
		process.env.NEXT_PUBLIC_SERVER_URL ??
		null
	);
}

/** A read that must not hold a page up long, or must be fresher than the
 *  crawler default: its own time limit and cache age. */
export interface ReadOptions {
	revalidateSeconds?: number;
	timeoutMs?: number;
}

export async function readApi<T>(
	path: string,
	parse: (value: unknown) => T | null,
	options: ReadOptions = {}
): Promise<T | null> {
	const base = apiBase();
	if (!base) {
		return null;
	}
	try {
		const response = await fetch(new URL(path, base), {
			next: { revalidate: options.revalidateSeconds ?? REVALIDATE_SECONDS },
			signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
		});
		return response.ok ? parse(await response.json()) : null;
	} catch {
		return null;
	}
}

/** As readApi, for a caller that must tell the API's own "no such thing"
 *  from a failure: `read` gets the status and the body of whatever came
 *  back. Null when there is no API or no answer at all. */
export async function readApiAnswer<T>(
	path: string,
	read: (status: number, body: unknown) => T | null,
	options: ReadOptions = {}
): Promise<T | null> {
	const base = apiBase();
	if (!base) {
		return null;
	}
	try {
		const response = await fetch(new URL(path, base), {
			next: { revalidate: options.revalidateSeconds ?? REVALIDATE_SECONDS },
			signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
		});
		const body: unknown = await response.json().catch(() => null);
		return read(response.status, body);
	} catch {
		return null;
	}
}
