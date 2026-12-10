// The choices tools/map-stills.json can make for a map's still, and the list
// file tools/map-stills.ts writes. No file or network access here, so the
// rules are tested on their own (map-stills-picks.test.ts).

import { createHash } from "node:crypto";

/** What a value in tools/map-stills.json asks for. */
export type StillPick =
	/** The widest screen-shaped screenshot of the map's Workshop page. */
	| { kind: "auto" }
	/** That screenshot of the Workshop page (1 is the first). */
	| { kind: "shot"; shot: number }
	/** A picture the site already has under public/assets/maps, as it is. */
	| { kind: "path"; path: string }
	/** A file of the TF2 Wiki, by its file name. */
	| { kind: "wiki"; file: string; url: string }
	/** The map's own 3D scene, drawn by tools/map-stills-render.ts: the
	 * still on disk is kept. */
	| { kind: "render" };

const WIKI_IMAGES = "https://wiki.teamfortress.com/w/images";
const PICTURE_FILE = /\.(jpe?g|png)$/i;

/** Where the TF2 Wiki keeps a file: MediaWiki's hashed folders, from the
 * MD5 of the file name with spaces as underscores. */
export function wikiImageUrl(file: string): string {
	const name = file.trim().replaceAll(" ", "_");
	const hash = createHash("md5").update(name).digest("hex");
	return `${WIKI_IMAGES}/${hash.slice(0, 1)}/${hash.slice(0, 2)}/${encodeURIComponent(name)}`;
}

/** Reads one value of tools/map-stills.json (undefined: no entry). */
export function parsePick(
	mapId: string,
	value: number | string | undefined
): StillPick {
	if (value === undefined) {
		return { kind: "auto" };
	}
	if (typeof value === "number") {
		if (!Number.isInteger(value) || value < 1) {
			throw new Error(`${mapId}: a screenshot number starts at 1`);
		}
		return { kind: "shot", shot: value };
	}
	if (value === "render") {
		return { kind: "render" };
	}
	if (value.startsWith("wiki:")) {
		const file = value.slice("wiki:".length).trim();
		if (!PICTURE_FILE.test(file)) {
			throw new Error(`${mapId}: a TF2 Wiki pick names a .jpg or .png file`);
		}
		return { file, kind: "wiki", url: wikiImageUrl(file) };
	}
	if (!value.endsWith(".webp") || value.includes("..")) {
		throw new Error(
			`${mapId}: a picked picture is a .webp under public/assets/maps`
		);
	}
	return { kind: "path", path: value };
}

export interface StillSize {
	height: number;
	id: string;
	width: number;
}

/** The list the site reads (apps/web/src/components/map-stills.ts), sorted
 * by map id. */
export function stillsListFile(stills: readonly StillSize[]): string {
	const lines = [...stills]
		.sort((a, b) => a.id.localeCompare(b.id))
		.map(
			(still) =>
				`\t${still.id}: { height: ${still.height}, width: ${still.width} },`
		);
	return `// Written by tools/map-stills.ts: the still of each Workshop map, sharp at
// full screen, in public/assets/maps/stills/<map>.webp. Do not edit by hand;
// run the tool.

export const MAP_STILLS: Readonly<
\tRecord<string, { height: number; width: number }>
> = {
${lines.join("\n")}
};
`;
}
