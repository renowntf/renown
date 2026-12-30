// A call that never reached the API. The browser throws its own words for it
// ("Failed to fetch", "Load failed"), which tell a person nothing, so forms
// that show an error's message run their calls through reachRenown.

export const OFFLINE =
	"Could not reach Renown. Check your connection and try again.";

/** What the call answers; a lost connection throws OFFLINE instead of the
 * browser's own words. A call the page itself stopped stays as it is. */
export async function reachRenown<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (error) {
		// fetch throws a TypeError when no answer came.
		throw error instanceof TypeError ? new Error(OFFLINE) : error;
	}
}
