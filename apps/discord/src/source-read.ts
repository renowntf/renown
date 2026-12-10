// The shared pieces of the bot's reads over the API's own public routes
// (source-boards.ts, source-mercs.ts): the reader and the guards that turn
// its JSON into plain values without trusting its shape.

/** One request to the API's own routes, answered with its status and JSON. */
export type ApiReader = (
	path: string
) => Promise<{ status: number; body: unknown }>;

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A non-blank string, or undefined. */
export function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() ? value : undefined;
}

/** A finite number, never below 0; anything else is 0. */
export function count(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value)
		? Math.max(0, value)
		: 0;
}

/** The JSON object a route answered with 200, or null. */
export async function readObject(
	api: ApiReader,
	path: string
): Promise<Record<string, unknown> | null> {
	const answer = await api(path);
	return answer.status === 200 && isRecord(answer.body) ? answer.body : null;
}
