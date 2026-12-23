/**
 * The address of the resized pictures, so the edge (Cloudflare) can keep
 * them. Next's own address, /_next/image, has no file extension, and the edge
 * keeps only addresses that end in one: every picture of every visit was
 * asked from the web server, the largest one of each page too (#322).
 *
 * The address names the art: a hash of every picture in public/. A deploy
 * that changes a picture under the same name gets a new address, so a kept
 * copy is never out of date, and a deploy that changes none keeps the copies.
 *
 * These are public pictures only (the site's art, Steam avatars and the TF2
 * wiki's): the optimizer asks for them without the visitor's cookies.
 *
 * Read by next.config.ts at build time only; code in the browser takes the
 * address from optimized-image.ts.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PICTURE = /\.(avif|gif|jpe?g|png|webp)$/i;

/** How long a browser and the edge keep a resized picture: a week. */
export const PICTURE_CACHE_SECONDS = 604_800;

/** The address for the pictures in `folder` as they are now. */
export function picturePath(folder: string): string {
	const hash = createHash("sha256");
	const files = existsSync(folder)
		? readdirSync(folder, { encoding: "utf8", recursive: true })
		: [];
	const pictures = files
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => PICTURE.test(file))
		.sort();
	for (const file of pictures) {
		hash.update(`${file}\0`);
		hash.update(readFileSync(join(folder, file)));
	}
	return `/pictures/${hash.digest("hex").slice(0, 12)}/picture.webp`;
}

/** Sends the pictures' address, of this build or another, to the optimizer. */
export const PICTURE_REWRITE = {
	destination: "/_next/image",
	source: "/pictures/:art/picture.webp",
};

const NOT_AT_THE_EDGE = [
	{ key: "Cloudflare-CDN-Cache-Control", value: "no-store" },
];

/**
 * What the edge must not keep, for the address `path`:
 * - the answer to a browser that does not read WebP: it gets a PNG or JPEG,
 *   and the edge would hand that heavier file to everyone;
 * - the answer to another build's address, asked while a deploy switches
 *   over: it would keep this build's art under the other's address.
 */
export function pictureEdgeRules(path: string) {
	const art = path.split("/")[2];
	return [
		{
			headers: NOT_AT_THE_EDGE,
			missing: [
				{ key: "accept", type: "header" as const, value: ".*image/webp.*" },
			],
			source: PICTURE_REWRITE.source,
		},
		{
			headers: NOT_AT_THE_EDGE,
			source: `/pictures/:art((?!${art}/)[^/]+)/picture.webp`,
		},
	];
}
