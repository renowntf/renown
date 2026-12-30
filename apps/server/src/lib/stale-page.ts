// What a save answers that was made from an old copy of a staff page. Both
// come with a 409, and nothing was written.

/** The page is older than this API: it does not say what it was made from. */
export const OLD_PAGE =
	"This page is out of date. Load it again, then make your change.";

/** Another admin saved after this page was read. */
export function changedMeanwhile(what: string): string {
	return `Somebody changed ${what} after you opened this page. Nothing was saved. Look at what is set now, then make your change.`;
}
