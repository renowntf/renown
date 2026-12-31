// Imports one map: reads its mission archive (and the map's own packed
// files), checks every population file and builds the catalog entries.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { WorkshopMapDefinition } from "../../packages/game-data/src/workshop";
import { workshopMissionFile } from "../../packages/game-data/src/workshop-files";
import { withTf2ClassIcons } from "../../packages/game-data/src/workshop-icons";
import {
	difficultyFromPopfileName,
	fallbackMissionName,
	missionDownloadLink,
	STOCK_BASE_POPFILES,
	summarizePopfile,
} from "../../packages/game-data/src/workshop-popfile";
import type { ImportedWorkshopMission } from "../../packages/game-data/src/workshop-sources";
import {
	type ArchiveEntry,
	bspPakfile,
	listArchive,
	readArchiveEntry,
} from "../workshop-archive";
import {
	BSP_ENTRY,
	CACHE_DIR,
	MAP_NAME,
	MAX_ARCHIVE_BYTES,
	MAX_IMAGE_BYTES,
	MAX_POPFILE_BYTES,
	type MapSource,
	type Options,
	POP_ENTRY,
	ROOT,
	SAFE_NAME,
	type SteamItem,
	WORKSHOP_COPY,
} from "./config";
import {
	cleanLabel,
	downloadWorkshopMap,
	fetchBytes,
	sha256,
	workshopAuthors,
} from "./steam";

export interface PopEntry {
	bytes: Buffer;
	name: string;
}

/**
 * The file with TF2's own pictures in the wave bar: a server sends players no
 * extra files, so an author's own picture would show as a purple square.
 * `bases` are the files it builds on.
 */
function tf2IconsOnly(bytes: Buffer, bases: readonly Buffer[] = []): Buffer {
	return Buffer.from(
		withTf2ClassIcons(
			bytes.toString("latin1"),
			bases.map((base) => base.toString("latin1"))
		).text,
		"latin1"
	);
}

/** Every readable population file of an archive, by lower-case name. */
export function populationFiles(archive: Buffer): {
	maps: string[];
	pops: Map<string, PopEntry>;
	unreadable: string[];
} {
	const pops = new Map<string, PopEntry>();
	const maps: string[] = [];
	const unreadable: string[] = [];
	let entries: ArchiveEntry[];
	try {
		entries = listArchive(archive);
	} catch {
		return { maps, pops, unreadable };
	}
	for (const entry of entries) {
		const map = BSP_ENTRY.exec(entry.name);
		if (map?.[2]) {
			maps.push(map[2].toLowerCase());
			continue;
		}
		const name = POP_ENTRY.exec(entry.name)?.[2]?.toLowerCase();
		// Authors also pack copies under the name a Workshop map runs as
		// ("workshop/<map>.ugc<id>.pop"). Those are the same missions again.
		if (
			!(name && SAFE_NAME.test(name)) ||
			name.includes(".ugc") ||
			WORKSHOP_COPY.test(entry.name)
		) {
			continue;
		}
		const bytes = readArchiveEntry(archive, entry, MAX_POPFILE_BYTES);
		if (bytes) {
			pops.set(name, { bytes: tf2IconsOnly(bytes), name });
		} else {
			unreadable.push(name);
		}
	}
	return { maps, pops, unreadable };
}

/** The archive behind the mission link, or null for missions packed in the map. */
export async function missionArchive(
	source: MapSource
): Promise<Buffer | null> {
	if (source.missions.file) {
		return readFile(resolve(ROOT, source.missions.file));
	}
	if (!source.missions.link) {
		return null;
	}
	const link = missionDownloadLink(source.missions.link);
	if (link.kind === "manual") {
		throw new Error(
			`the mission link cannot be downloaded by a script (${link.reason}). Download it by hand and set "file" in the sources.`
		);
	}
	const cached = join(CACHE_DIR, "missions", `${source.workshopId}.zip`);
	if (existsSync(cached)) {
		return readFile(cached);
	}
	const bytes = await fetchBytes(link.url, MAX_ARCHIVE_BYTES);
	await mkdir(dirname(cached), { recursive: true });
	await writeFile(cached, bytes);
	return bytes;
}

export interface ImportedMap {
	files: Map<string, Buffer>;
	image: Buffer | null;
	map: WorkshopMapDefinition;
	missions: ImportedWorkshopMission[];
	notes: string[];
}

export function imageExtension(bytes: Buffer): string | null {
	if (bytes[0] === 0xff && bytes[1] === 0xd8) {
		return "jpg";
	}
	if (bytes.toString("latin1", 1, 4) === "PNG") {
		return "png";
	}
	return null;
}

export async function importMap(
	source: MapSource,
	item: SteamItem,
	options: Options
): Promise<ImportedMap> {
	const notes: string[] = [];
	const archive = await missionArchive(source);
	if (!(archive || options.steamcmd)) {
		throw new Error(
			"its missions are packed in the map file, which needs --steamcmd to read"
		);
	}
	const {
		maps: archiveMaps,
		pops,
		unreadable,
	} = archive
		? populationFiles(archive)
		: { maps: [], pops: new Map<string, PopEntry>(), unreadable: [] };
	const itemUrl = `https://steamcommunity.com/sharedfiles/filedetails/?id=${source.workshopId}`;

	let mapId = source.mapId?.toLowerCase();
	if (options.steamcmd) {
		const download = await downloadWorkshopMap(
			options.steamcmd,
			source.workshopId
		);
		if (!download) {
			throw new Error("steamcmd did not download the map");
		}
		if (mapId && mapId !== download.mapId) {
			throw new Error(
				`the sources say the map file is ${mapId}, but Steam has ${download.mapId}`
			);
		}
		mapId = download.mapId;
		// Missions packed into the map itself count too; a loose file from
		// the author's link wins over a packed one, as it does in the game.
		const pak = bspPakfile(download.bytes);
		if (pak) {
			const packed = populationFiles(pak);
			for (const [name, entry] of packed.pops) {
				if (!pops.has(name)) {
					pops.set(name, entry);
				}
			}
			if (packed.unreadable.length > 0) {
				notes.push(
					`${packed.unreadable.length} population files packed in the map are compressed and were not read`
				);
			}
		}
	}
	if (!mapId) {
		const [only] = archiveMaps;
		if (archiveMaps.length === 1 && only) {
			mapId = only;
			notes.push(
				`map file name ${mapId} is taken from the mission archive, not checked against Steam`
			);
		} else {
			throw new Error(
				'the map file name is unknown: set "mapId" in the sources or run with --steamcmd'
			);
		}
	}
	if (!MAP_NAME.test(mapId)) {
		throw new Error(
			`the map file name ${mapId} has characters the API does not take`
		);
	}
	if (unreadable.length > 0) {
		notes.push(`${unreadable.length} population files could not be read`);
	}

	const steamTitle = item.title ?? mapId;
	const label = source.label ?? cleanLabel(steamTitle);
	const authors = source.authors ?? (await workshopAuthors(source.workshopId));
	const files = new Map<string, Buffer>();
	const missions: ImportedWorkshopMission[] = [];
	const wanted = source.missions.only
		? new Set(source.missions.only.map((name) => name.toLowerCase()))
		: null;

	for (const [name, entry] of [...pops].sort(([a], [b]) =>
		a.localeCompare(b)
	)) {
		if (wanted && !wanted.has(name)) {
			continue;
		}
		const summary = summarizePopfile(entry.bytes.toString("utf8"));
		if (!summary || summary.waves === 0) {
			continue;
		}
		// A mission is taken only with every file it builds on.
		const needed = new Map<string, Buffer>();
		const queue = [...summary.bases];
		let missing: string | null = null;
		while (queue.length > 0 && !missing) {
			const base = queue.pop() ?? "";
			if (STOCK_BASE_POPFILES.has(base) || needed.has(base)) {
				continue;
			}
			const found = pops.get(base);
			if (!found) {
				missing = base;
				break;
			}
			needed.set(base, found.bytes);
			queue.push(
				...(summarizePopfile(found.bytes.toString("utf8"))?.bases ?? [])
			);
		}
		if (missing) {
			notes.push(
				`${name} skipped: it needs ${missing}.pop, which is not in the archive`
			);
			continue;
		}
		for (const [base, bytes] of needed) {
			files.set(base, bytes);
		}
		// Again, now with the templates of the files it builds on.
		entry.bytes = tf2IconsOnly(entry.bytes, [...needed.values()]);
		const note = source.missions.notes?.[name];
		const difficulty =
			note?.difficulty ?? difficultyFromPopfileName(name, mapId);
		missions.push({
			addedIn: source.addedIn,
			// Unknown stays empty: the map's authors did not write every mission.
			author: note?.author ?? "",
			bytes: entry.bytes.length,
			difficulty,
			downloadUrl: source.missions.link ?? itemUrl,
			id: name,
			licence: source.missions.licence,
			mapId,
			name: note?.name ?? fallbackMissionName(name, mapId, label, difficulty),
			popfile: name,
			sha256: sha256(entry.bytes),
			signature: summary.hasTank ? "tank" : "bomb-carrier",
			sourceUrl: itemUrl,
			waves: summary.waves,
		});
	}
	// One mission under two file names counts once: the name the sources
	// know, else the map's own name, else the first.
	const unique = new Map<string, ImportedWorkshopMission>();
	for (const mission of missions) {
		const kept = unique.get(mission.sha256);
		const rank = (entry: ImportedWorkshopMission) =>
			(source.missions.notes?.[entry.popfile] ? 2 : 0) +
			(entry.popfile === mapId ? 1 : 0);
		if (!kept || rank(mission) > rank(kept)) {
			unique.set(mission.sha256, mission);
		}
	}
	if (unique.size < missions.length) {
		notes.push(
			`${missions.length - unique.size} missions were copies of another and were left out`
		);
		missions.splice(0, missions.length, ...unique.values());
	}
	if (missions.length === 0) {
		throw new Error(
			archive
				? "no usable population file in the mission archive"
				: "no readable population file is packed in the map"
		);
	}

	// The server gets each mission under the template's name, which says how
	// hard it is (#315). The mission keeps the archive's name on record.
	for (const mission of missions) {
		const file = workshopMissionFile(mission);
		const entry = pops.get(mission.popfile);
		if (!entry || files.has(file)) {
			throw new Error(`two population files would be named ${file}.pop`);
		}
		files.set(file, entry.bytes);
	}

	let image: Buffer | null = null;
	let imagePath: string | null = null;
	if (item.preview_url) {
		try {
			image = await fetchBytes(item.preview_url, MAX_IMAGE_BYTES);
			const extension = imageExtension(image);
			if (extension) {
				imagePath = `/assets/maps/workshop/${mapId}.${extension}`;
			} else {
				image = null;
			}
		} catch {
			notes.push("the Workshop picture could not be downloaded");
		}
	}

	return {
		files,
		image,
		map: {
			addedIn: source.addedIn,
			authorIds: authors.map((author) => author.steamId),
			authors: authors.map((author) => author.name),
			fileSizeBytes: Number(item.file_size ?? 0),
			id: mapId,
			image: imagePath,
			label,
			updatedAt: new Date((item.time_updated ?? 0) * 1000).toISOString(),
			workshopId: source.workshopId,
		},
		missions,
		notes,
	};
}
