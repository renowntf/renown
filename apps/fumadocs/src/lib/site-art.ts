/*
 * The art that renown.tf serves, as the manual asks for it. The manual ships
 * no picture files of its own.
 */

const SITE = "https://renown.tf";

/** A renown.tf asset path ("/assets/...") as a full address; anything else as given. */
export function artUrl(src: string): string {
	return src.startsWith("/assets/") ? `${SITE}${src}` : src;
}

/**
 * renown.tf's own resizer (apps/web/src/lib/picture-cache.ts). The site has a
 * hash of its art where this says "docs"; the manual does not know that hash,
 * and the site answers any name.
 */
const RESIZER = `${SITE}/pictures/docs/picture.webp`;

/** Widths the resizer answers (Next's own list); it refuses any other. */
const WIDTHS = [256, 384, 640, 828, 1080] as const;

/** Two cards in a row on a phone; above that a card is 400 pixels or less. */
const SIZES = "(max-width: 640px) 50vw, 400px";

const PHOTO = /^\/assets\/.+\.(?:jpe?g|png|webp)$/;

/**
 * `srcSet` and `sizes` for the photo of a picture card: the originals are up
 * to 1920 pixels wide, and a card is about 200 on a phone (#783). Nothing for
 * art the resizer does not take.
 */
export function cardSizes(art: string): { sizes?: string; srcSet?: string } {
	if (!PHOTO.test(art)) {
		return {};
	}
	const source = `${RESIZER}?url=${encodeURIComponent(art)}`;
	return {
		sizes: SIZES,
		srcSet: WIDTHS.map((width) => `${source}&w=${width}&q=75 ${width}w`).join(
			", "
		),
	};
}
