/** A Steam avatar URL a page may show, or null. */
export function avatarUrl(image: unknown): string | null {
	return typeof image === "string" && image.startsWith("https://")
		? image
		: null;
}
