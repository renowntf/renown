// A local picture through Next's own image optimizer, for the places that do
// not go through next/image's own sizing: a CSS background, or a small
// <Image unoptimized>. The optimizer answers in WebP or AVIF at the width
// asked, so a 1.6 MB painted PNG behind the season pass arrives in a few
// dozen KB.

/** The optimizer's address, as next/image uses it (src/lib/picture-cache.ts,
 *  next.config.ts). Next's own where no build named one, as in the tests. */
const PICTURE_PATH = process.env.RENOWN_PICTURE_PATH || "/_next/image";

/** Widths the optimizer answers (Next's default image and device sizes). */
export type OptimizedWidth = 128 | 256 | 384 | 828 | 1920;

/** The optimizer's address for `src` at `width`. Only a local PNG, JPEG or
 *  WebP goes through; an SVG or another host's picture comes back as it is. */
export function optimizedImage(src: string, width: OptimizedWidth): string {
	if (!(src.startsWith("/") && RASTER.test(src))) {
		return src;
	}
	return `${PICTURE_PATH}?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

const RASTER = /\.(png|jpe?g|webp)$/i;
