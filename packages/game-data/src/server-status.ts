// One line for the state of Renown's servers, from the API's own answer
// (`open` of GET /api/renown/enlistment, the play gate). The site's ticker,
// Enlist, the update page's note and the queue say it the same way, and the API's
// refusal to queue while play is shut (403, code SERVERS_CLOSED) carries it
// too. It says what is true now and nothing about why or when.

/** The line while play is shut. */
export const SERVERS_CLOSED = "Servers are closed right now";

/** The `code` of the API's refusal to queue while play is shut. */
export const SERVERS_CLOSED_CODE = "SERVERS_CLOSED";

/** The status line for the play gate, or null while the servers are open. */
export function serverStatusLine(open: boolean): string | null {
	return open ? null : SERVERS_CLOSED;
}

/** True for the API's refusal to queue while play is shut. */
export function isServersClosed(status: number, body: unknown): boolean {
	return (
		status === 403 &&
		typeof body === "object" &&
		body !== null &&
		(body as { code?: unknown }).code === SERVERS_CLOSED_CODE
	);
}
