// What every part of the mock API (tools/dev-mock-*.ts) hands back to
// dev-mock-api.ts: a JSON body and an HTTP status, plus the small helpers the
// parts share to build one and to read a request's JSON body.

export interface MockAnswer {
	body: unknown;
	status: number;
}

/** A 200 answer. */
export function ok(body: unknown): MockAnswer {
	return { body, status: 200 };
}

/** An error answer, shaped as the real API sends one: { error }. */
export function refuse(error: string, status: number): MockAnswer {
	return { body: { error }, status };
}

/** The request's JSON object, or an empty one when it sent none. */
export async function readJsonBody(
	request: Request
): Promise<Record<string, unknown>> {
	const value: unknown = await request.json().catch(() => null);
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}
