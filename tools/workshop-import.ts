// Builds the Workshop catalog (packages/game-data/src/workshop-catalog.ts)
// from tools/workshop-sources.json.
//
// A Steam Workshop map carries only the map. Its missions (population files)
// are published by their authors as a download link on the Workshop page.
// This tool reads the map's facts from Steam, downloads the mission archive
// from that link, checks every population file, copies the good ones to
// game/tf/scripts/population and writes the catalog.
//
//   bun tools/workshop-import.ts discover   list popular maps not in the sources
//   bun tools/workshop-import.ts import     build the catalog from the sources
//   bun tools/workshop-import.ts check      compare the catalog with Steam
//
// See apps/fumadocs/content/docs/workshop-maps.mdx for the season routine.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type {
	WorkshopMapDefinition,
	WorkshopMissionDefinition,
} from "../packages/game-data/src/workshop";
import {
	WORKSHOP_CATALOG_FILES,
	WORKSHOP_CATALOG_MAPS,
	WORKSHOP_CATALOG_MISSIONS,
} from "../packages/game-data/src/workshop-catalog";
import {
	difficultyFromPopfileName,
	fallbackMissionName,
	missionDownloadLink,
	STOCK_BASE_POPFILES,
	summarizePopfile,
} from "../packages/game-data/src/workshop-popfile";
import {
	type ArchiveEntry,
	bspPakfile,
	listArchive,
	readArchiveEntry,
} from "./workshop-archive";

const ROOT = resolve(import.meta.dirname, "..");
const SOURCES_FILE = join(ROOT, "tools", "workshop-sources.json");
const CATALOG_FILE = join(
	ROOT,
	"packages",
	"game-data",
	"src",
	"workshop-catalog.ts"
);
const POPULATION_DIR = join(ROOT, "game", "tf", "scripts", "population");
const IMAGE_DIR = join(
	ROOT,
	"apps",
	"web",
	"public",
	"assets",
	"maps",
	"workshop"
);
const CACHE_DIR = join(ROOT, ".cache", "workshop");

const TF2_APP_ID = 440;
const MAX_POPFILE_BYTES = 2_000_000;
const MAX_ARCHIVE_BYTES = 700_000_000;
const MAX_IMAGE_BYTES = 4_000_000;
const USER_AGENT = "renown-workshop-import";
const SAFE_NAME = /^[a-z0-9][a-z0-9_.+-]*$/;
// The API takes map names of these characters only.
const MAP_NAME = /^[a-z0-9_]{1,64}$/;
const WORKSHOP_ID = /^\d{6,20}$/;
// Authors pack their missions in different folders, so any .pop file counts.
const POP_ENTRY = /(^|\/)([^/]+)\.pop$/i;
const WORKSHOP_COPY = /(^|\/)population\/workshop\//i;
const BSP_ENTRY = /(^|\/)([^/]+)\.bsp$/i;
const LINK = /https?:\/\/[^\s[\]"<>]+/g;
const CREATOR_NAME = /class="friendBlockContent">\s*([^<]*?)\s*<br>/g;
const SSR_DATA =
	/<script type="application\/json" id="valve-ssr-data"[^>]*>(.*?)<\/script>/s;
const MAP_TITLE_NOISE = /\b(mvm|\(mvm\))\b|[_]/gi;
const SPACES = /\s+/g;

interface MissionNote {
	author?: string;
	name?: string;
}

interface MissionSource {
	/** An archive a person downloaded by hand, relative to the repo root. */
	file?: string;
	/** What the source says about using its files, in its own words. */
	licence: string;
	/** The link the author publishes for the missions. */
	link?: string;
	/** Names and authors of single missions, by population file name. */
	notes?: Record<string, MissionNote>;
	/** Take only these population files; absent means all of them. */
	only?: string[];
	/** True when the missions are inside the map file and need no link. */
	packed?: boolean;
}

interface MapSource {
	/** The season the map joins, such as "season-0". */
	addedIn: string;
	authors?: string[];
	label?: string;
	/** The map's file name on the Workshop, without ".bsp". */
	mapId?: string;
	missions: MissionSource;
	workshopId: string;
}

interface Sources {
	maps: MapSource[];
}

interface SteamItem {
	creator?: string;
	description?: string;
	file_size?: number | string;
	lifetime_subscriptions?: number;
	preview_url?: string;
	publishedfileid: string;
	result?: number;
	short_description?: string;
	subscriptions?: number;
	tags?: { tag?: string }[];
	time_updated?: number;
	title?: string;
}

interface Options {
	command: "check" | "discover" | "import";
	dryRun: boolean;
	limit: number;
	steamcmd: string | null;
}

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

function parseOptions(args: readonly string[]): Options {
	const options: Options = {
		command: "import",
		dryRun: false,
		limit: 30,
		steamcmd: null,
	};
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === "discover" || arg === "import" || arg === "check") {
			options.command = arg;
		} else if (arg === "--dry-run") {
			options.dryRun = true;
		} else if (arg === "--steamcmd") {
			options.steamcmd = args[++index] ?? fail("Missing path for --steamcmd");
		} else if (arg === "--limit") {
			options.limit = Number(args[++index]);
			if (!(Number.isInteger(options.limit) && options.limit > 0)) {
				fail("--limit needs a whole number above 0");
			}
		} else {
			fail(`Unknown argument ${arg}. Commands: discover, import, check.
Options: --steamcmd <steamcmd.exe> (read each map's file name from Steam),
--limit <count> (discover), --dry-run (import: write nothing).`);
		}
	}
	return options;
}

async function fetchBytes(url: string, maxBytes: number): Promise<Buffer> {
	const response = await fetch(url, {
		headers: { "user-agent": USER_AGENT },
		redirect: "follow",
		signal: AbortSignal.timeout(600_000),
	});
	if (!response.ok) {
		throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
	}
	const bytes = Buffer.from(await response.arrayBuffer());
	if (bytes.length > maxBytes) {
		throw new Error(`file is larger than ${maxBytes} bytes`);
	}
	return bytes;
}

/** The facts Steam publishes about Workshop items, without a key. */
async function steamItems(ids: readonly string[]): Promise<SteamItem[]> {
	if (ids.length === 0) {
		return [];
	}
	const body = new URLSearchParams({ itemcount: String(ids.length) });
	for (const [index, id] of ids.entries()) {
		body.set(`publishedfileids[${index}]`, id);
	}
	const response = await fetch(
		"https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/",
		{ body, method: "POST", signal: AbortSignal.timeout(60_000) }
	);
	if (!response.ok) {
		throw new Error(`Steam answered HTTP ${response.status}`);
	}
	const json = (await response.json()) as {
		response?: { publishedfiledetails?: SteamItem[] };
	};
	return json.response?.publishedfiledetails ?? [];
}

function decodeEntities(text: string): string {
	return text
		.replaceAll("&amp;", "&")
		.replaceAll("&lt;", "<")
		.replaceAll("&gt;", ">")
		.replaceAll("&quot;", '"')
		.replaceAll("&#039;", "'")
		.replaceAll("&#39;", "'");
}

/** The names under "Created by" on the item's Workshop page. */
async function workshopAuthors(workshopId: string): Promise<string[]> {
	try {
		const page = (
			await fetchBytes(
				`https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`,
				5_000_000
			)
		).toString("utf8");
		const start = page.indexOf('class="creatorsBlock"');
		if (start < 0) {
			return [];
		}
		const end = page.indexOf('class="rightDetailsBlock"', start);
		const block = page.slice(start, end > 0 ? end : start + 20_000);
		const names = [...block.matchAll(CREATOR_NAME)]
			.map((match) => decodeEntities(match[1] ?? "").trim())
			.filter((name) => name.length > 0);
		return [...new Set(names)];
	} catch {
		return [];
	}
}

function cleanLabel(title: string): string {
	return title.replaceAll(MAP_TITLE_NOISE, " ").replaceAll(SPACES, " ").trim();
}

function sha256(bytes: Buffer): string {
	return createHash("sha256").update(bytes).digest("hex");
}

/** Downloads one Workshop item with steamcmd and returns its map file. */
async function downloadWorkshopMap(
	steamcmd: string,
	workshopId: string
): Promise<{ bytes: Buffer; mapId: string } | null> {
	const installDir = join(CACHE_DIR, "steam");
	const itemDir = join(
		installDir,
		"steamapps",
		"workshop",
		"content",
		String(TF2_APP_ID),
		workshopId
	);
	if (!existsSync(itemDir)) {
		await mkdir(installDir, { recursive: true });
		spawnSync(
			steamcmd,
			[
				"+force_install_dir",
				installDir,
				"+login",
				"anonymous",
				"+workshop_download_item",
				String(TF2_APP_ID),
				workshopId,
				"+quit",
			],
			{ stdio: "ignore", timeout: 1_800_000 }
		);
	}
	if (!existsSync(itemDir)) {
		return null;
	}
	for (const name of await readdir(itemDir, { recursive: true })) {
		const mapId = BSP_ENTRY.exec(name.replaceAll("\\", "/"))?.[2];
		if (mapId) {
			return {
				bytes: await readFile(join(itemDir, name)),
				mapId: mapId.toLowerCase(),
			};
		}
	}
	return null;
}

interface PopEntry {
	bytes: Buffer;
	name: string;
}

/** Every readable population file of an archive, by lower-case name. */
function populationFiles(archive: Buffer): {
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
			pops.set(name, { bytes, name });
		} else {
			unreadable.push(name);
		}
	}
	return { maps, pops, unreadable };
}

/** The archive behind the mission link, or null for missions packed in the map. */
async function missionArchive(source: MapSource): Promise<Buffer | null> {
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

interface ImportedMap {
	files: Map<string, Buffer>;
	image: Buffer | null;
	map: WorkshopMapDefinition;
	missions: WorkshopMissionDefinition[];
	notes: string[];
}

function imageExtension(bytes: Buffer): string | null {
	if (bytes[0] === 0xff && bytes[1] === 0xd8) {
		return "jpg";
	}
	if (bytes.toString("latin1", 1, 4) === "PNG") {
		return "png";
	}
	return null;
}

async function importMap(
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
	const missions: WorkshopMissionDefinition[] = [];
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
		files.set(name, entry.bytes);
		const note = source.missions.notes?.[name];
		const difficulty = difficultyFromPopfileName(name, mapId);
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
	const unique = new Map<string, WorkshopMissionDefinition>();
	for (const mission of missions) {
		const kept = unique.get(mission.sha256);
		const rank = (entry: WorkshopMissionDefinition) =>
			(source.missions.notes?.[entry.popfile] ? 2 : 0) +
			(entry.popfile === mapId ? 1 : 0);
		if (!kept || rank(mission) > rank(kept)) {
			unique.set(mission.sha256, mission);
		}
	}
	if (unique.size < missions.length) {
		for (const mission of missions) {
			if (unique.get(mission.sha256) !== mission) {
				files.delete(mission.popfile);
			}
		}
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
			authors,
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

function literal(value: unknown, indent: string): string {
	if (Array.isArray(value)) {
		if (value.length === 0) {
			return "[]";
		}
		const inner = `${indent}\t`;
		return `[\n${value.map((entry) => `${inner}${literal(entry, inner)},\n`).join("")}${indent}]`;
	}
	if (value && typeof value === "object") {
		const inner = `${indent}\t`;
		const lines = Object.entries(value)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, entry]) => `${inner}${key}: ${literal(entry, inner)},\n`);
		return `{\n${lines.join("")}${indent}}`;
	}
	return JSON.stringify(value);
}

function catalogSource(
	maps: readonly WorkshopMapDefinition[],
	missions: readonly WorkshopMissionDefinition[],
	files: readonly string[]
): string {
	return `// Written by tools/workshop-import.ts from tools/workshop-sources.json.
// Do not edit by hand: change the sources file and run the tool.

import type {
	WorkshopMapDefinition,
	WorkshopMissionDefinition,
} from "./workshop";

export const WORKSHOP_CATALOG_MAPS: readonly WorkshopMapDefinition[] = ${literal(maps, "")};

export const WORKSHOP_CATALOG_MISSIONS: readonly WorkshopMissionDefinition[] =
	${literal(missions, "\t")};

/**
 * Every population file the tool put in game/tf/scripts/population, without
 * ".pop": the missions and the template files they build on.
 */
export const WORKSHOP_CATALOG_FILES: readonly string[] = ${literal(files, "")};
`;
}

async function readSources(): Promise<Sources> {
	const sources = JSON.parse(await readFile(SOURCES_FILE, "utf8")) as Sources;
	const seen = new Set<string>();
	for (const map of sources.maps) {
		if (!WORKSHOP_ID.test(map.workshopId)) {
			fail(`Bad workshopId ${map.workshopId} in the sources`);
		}
		if (seen.has(map.workshopId)) {
			fail(`Workshop item ${map.workshopId} is in the sources twice`);
		}
		seen.add(map.workshopId);
		const missions = map.missions;
		if (
			!(
				map.addedIn &&
				missions?.licence &&
				(missions.link || missions.file || missions.packed)
			)
		) {
			fail(
				`Workshop item ${map.workshopId} needs addedIn, missions.licence and one of missions.link, missions.file or missions.packed`
			);
		}
	}
	return sources;
}

async function runImport(options: Options): Promise<void> {
	const sources = await readSources();
	const items = new Map(
		(await steamItems(sources.maps.map((map) => map.workshopId))).map(
			(item): [string, SteamItem] => [item.publishedfileid, item]
		)
	);
	const imported: ImportedMap[] = [];
	const failures: string[] = [];
	const owners = new Map<string, string>();
	for (const source of sources.maps) {
		const item = items.get(source.workshopId);
		const title = item?.title ?? source.workshopId;
		try {
			if (!item || item.result !== 1) {
				throw new Error("Steam does not list this Workshop item");
			}
			const result = await importMap(source, item, options);
			// Two maps may ship a support file under one name. They can share
			// it only when it is the same file.
			for (const [name, bytes] of result.files) {
				const hash = sha256(bytes);
				const owner = owners.get(name);
				if (owner && owner !== hash) {
					throw new Error(
						`${name}.pop differs from the file of the same name another map already installed`
					);
				}
			}
			for (const [name, bytes] of result.files) {
				owners.set(name, sha256(bytes));
			}
			imported.push(result);
			console.log(
				`ok    ${title}: ${result.map.id}, ${result.missions.length} missions, ${result.files.size} files`
			);
			for (const note of result.notes) {
				console.log(`      note: ${note}`);
			}
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			failures.push(`${title} (${source.workshopId}): ${reason}`);
			console.log(`FAIL  ${title}: ${reason}`);
		}
	}

	const maps = imported
		.map((entry) => entry.map)
		.sort((a, b) => a.id.localeCompare(b.id));
	const missions = imported
		.flatMap((entry) => entry.missions)
		.sort((a, b) => a.popfile.localeCompare(b.popfile));
	console.log(
		`\n${maps.length} maps, ${missions.length} missions, ${failures.length} failed`
	);
	if (options.dryRun) {
		console.log("Dry run: nothing written.");
		return;
	}
	await mkdir(POPULATION_DIR, { recursive: true });
	await mkdir(IMAGE_DIR, { recursive: true });
	const files = [...owners.keys()].sort((a, b) => a.localeCompare(b));
	// A file the last import installed and this one no longer has is removed,
	// so a map that leaves the sources leaves the game servers too.
	for (const name of WORKSHOP_CATALOG_FILES) {
		if (!owners.has(name) && SAFE_NAME.test(name)) {
			await rm(join(POPULATION_DIR, `${name}.pop`), { force: true });
		}
	}
	for (const entry of imported) {
		for (const [name, bytes] of entry.files) {
			await writeFile(join(POPULATION_DIR, `${name}.pop`), bytes);
		}
		if (entry.image && entry.map.image) {
			await writeFile(join(IMAGE_DIR, basename(entry.map.image)), entry.image);
		}
	}
	await writeFile(CATALOG_FILE, catalogSource(maps, missions, files));
	spawnSync(
		join(ROOT, "node_modules", ".bin", "biome"),
		["format", "--write", CATALOG_FILE],
		{ shell: true, stdio: "ignore" }
	);
	if (failures.length > 0) {
		process.exitCode = 1;
	}
}

interface BrowseResult extends SteamItem {
	results?: unknown;
}

function collectBrowseResults(node: unknown, found: SteamItem[]): void {
	if (Array.isArray(node)) {
		for (const entry of node) {
			collectBrowseResults(entry, found);
		}
		return;
	}
	if (typeof node === "string") {
		if (
			(node.startsWith("{") || node.startsWith("[")) &&
			node.includes("publishedfileid")
		) {
			try {
				collectBrowseResults(JSON.parse(node), found);
			} catch {
				// Not JSON after all.
			}
		}
		return;
	}
	if (!node || typeof node !== "object") {
		return;
	}
	const record = node as BrowseResult;
	if (typeof record.publishedfileid === "string" && record.title) {
		found.push(record);
	}
	for (const value of Object.values(record)) {
		collectBrowseResults(value, found);
	}
}

async function runDiscover(options: Options): Promise<void> {
	const sources = await readSources();
	const known = new Set(sources.maps.map((map) => map.workshopId));
	const found = new Map<string, SteamItem>();
	for (
		let page = 1;
		page <= 4 && found.size < options.limit + known.size;
		page++
	) {
		const url = `https://steamcommunity.com/workshop/browse/?appid=${TF2_APP_ID}&requiredtags%5B%5D=Mann+vs.+Machine&browsesort=totaluniquesubscribers&section=readytouseitems&actualsort=totaluniquesubscribers&p=${page}`;
		const html = (await fetchBytes(url, 5_000_000)).toString("utf8");
		const data = SSR_DATA.exec(html)?.[1];
		if (!data) {
			fail("Steam's Workshop browse page has changed: no item data found.");
		}
		const items: SteamItem[] = [];
		collectBrowseResults(JSON.parse(data), items);
		for (const item of items) {
			found.set(item.publishedfileid, item);
		}
	}
	// The browse page shortens descriptions, so ask Steam for the full text.
	const fresh = [...found.keys()].filter((id) => !known.has(id));
	const details = await steamItems(fresh.slice(0, options.limit));
	details.sort(
		(a, b) => (b.lifetime_subscriptions ?? 0) - (a.lifetime_subscriptions ?? 0)
	);
	console.log(
		`Most subscribed Mann vs. Machine maps on the Workshop that are not in the sources (${details.length}):\n`
	);
	for (const item of details) {
		console.log(
			`${item.publishedfileid}  ${item.title}  (${item.lifetime_subscriptions ?? 0} subscribers, updated ${new Date((item.time_updated ?? 0) * 1000).toISOString().slice(0, 10)})`
		);
		const links = new Set((item.description ?? "").match(LINK) ?? []);
		for (const link of links) {
			const target = missionDownloadLink(link);
			if (target.kind === "download" && !link.includes("imgur.com")) {
				console.log(`    link: ${link}`);
			} else if (target.kind === "manual" && link.includes("tf2maps")) {
				console.log(`    by hand: ${link} (${target.reason})`);
			}
		}
	}
}

async function runCheck(): Promise<void> {
	const items = new Map(
		(await steamItems(WORKSHOP_CATALOG_MAPS.map((map) => map.workshopId))).map(
			(item): [string, SteamItem] => [item.publishedfileid, item]
		)
	);
	let problems = 0;
	for (const map of WORKSHOP_CATALOG_MAPS) {
		const item = items.get(map.workshopId);
		if (!item || item.result !== 1) {
			problems++;
			console.log(
				`GONE     ${map.label}: Steam no longer lists item ${map.workshopId}`
			);
			continue;
		}
		const updatedAt = new Date((item.time_updated ?? 0) * 1000).toISOString();
		if (updatedAt !== map.updatedAt) {
			problems++;
			console.log(
				`UPDATED  ${map.label}: the Workshop file changed on ${updatedAt.slice(0, 10)}. Run import again; the map file name or the missions may have changed.`
			);
		}
	}
	const installed = new Set(
		existsSync(POPULATION_DIR) ? await readdir(POPULATION_DIR) : []
	);
	for (const name of WORKSHOP_CATALOG_FILES) {
		if (!installed.has(`${name}.pop`)) {
			problems++;
			console.log(
				`MISSING  ${name}.pop is in the catalog but not in game/tf/scripts/population`
			);
		}
	}
	for (const mission of WORKSHOP_CATALOG_MISSIONS) {
		const file = `${mission.popfile}.pop`;
		if (!installed.has(file)) {
			continue;
		}
		const hash = sha256(await readFile(join(POPULATION_DIR, file)));
		if (hash !== mission.sha256) {
			problems++;
			console.log(
				`CHANGED  ${file} is not the file the catalog was built from`
			);
		}
	}
	console.log(
		problems === 0
			? `All ${WORKSHOP_CATALOG_MAPS.length} maps and ${WORKSHOP_CATALOG_MISSIONS.length} missions match.`
			: `${problems} problems.`
	);
	if (problems > 0) {
		process.exitCode = 1;
	}
}

const options = parseOptions(process.argv.slice(2));
if (options.command === "discover") {
	await runDiscover(options);
} else if (options.command === "check") {
	await runCheck();
} else {
	await runImport(options);
}
