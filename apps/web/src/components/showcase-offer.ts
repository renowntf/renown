// What the showcase picker offers (showcase.tsx). Kept apart so it is
// tested without the page.

/**
 * The API's list of what you can feature, in the order of your Book, so
 * nothing picked is dropped on save. Without the API's list, what the page
 * counts as earned.
 */
export function showcaseOffer(
	earned: readonly string[],
	choices: readonly string[] | null
): string[] {
	if (!choices) {
		return [...earned];
	}
	const allowed = new Set(choices);
	const offer = earned.filter((key) => allowed.has(key));
	for (const key of choices) {
		if (!offer.includes(key)) {
			offer.push(key);
		}
	}
	return offer;
}
