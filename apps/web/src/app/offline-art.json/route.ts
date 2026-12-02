import { readdir, stat } from "node:fs/promises";
import path from "node:path";

// The small art of the site (icons, badges, medals, item pictures), listed
// once at build time. The service worker (public/sw.js) stores these files,
// so a screen that was never opened still has its pictures without a network.
// Large art, such as map pictures and backgrounds, is left out: it is stored
// when it is first seen.

export const dynamic = "force-static";

const FOLDERS = ["assets", "icons"];
const PICTURE = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;
/** A picture above this size is not small art. */
const MAX_FILE_BYTES = 120_000;
/** What a first visit may download for this, in total. */
const MAX_TOTAL_BYTES = 4_000_000;

type Picture = { bytes: number; url: string };

async function picturesIn(folder: string, url: string): Promise<Picture[]> {
	const entries = await readdir(folder, { withFileTypes: true }).catch(
		() => []
	);
	const found: Picture[] = [];
	for (const entry of entries) {
		const file = path.join(folder, entry.name);
		const fileUrl = `${url}/${entry.name}`;
		if (entry.isDirectory()) {
			found.push(...(await picturesIn(file, fileUrl)));
		} else if (PICTURE.test(entry.name)) {
			const { size } = await stat(file);
			if (size <= MAX_FILE_BYTES) {
				found.push({ bytes: size, url: fileUrl });
			}
		}
	}
	return found;
}

export async function GET() {
	const publicFolder = path.join(process.cwd(), "public");
	const pictures: Picture[] = [];
	for (const folder of FOLDERS) {
		pictures.push(
			...(await picturesIn(path.join(publicFolder, folder), `/${folder}`))
		);
	}
	// Smallest first, so the budget covers as many pictures as it can.
	pictures.sort((a, b) => a.bytes - b.bytes || a.url.localeCompare(b.url));
	const files: string[] = [];
	let total = 0;
	for (const picture of pictures) {
		if (total + picture.bytes > MAX_TOTAL_BYTES) {
			break;
		}
		total += picture.bytes;
		files.push(picture.url);
	}
	return Response.json({ bytes: total, files });
}
