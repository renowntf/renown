// Paths, limits and source types of the Workshop import tool, and its
// command line.

import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { MvmMissionDifficulty } from "../../packages/game-data/src/mvm-missions";

export const ROOT = resolve(import.meta.dirname, "..", "..");
export const SOURCES_FILE = join(ROOT, "tools", "workshop-sources.json");
export const CATALOG_FILE = join(
	ROOT,
	"packages",
	"game-data",
	"src",
	"workshop-catalog.ts"
);
export const CATALOG_SOURCES_FILE = join(
	ROOT,
	"packages",
	"game-data",
	"src",
	"workshop-catalog-sources.ts"
);
export const CATALOG_DIR = join(
	ROOT,
	"packages",
	"game-data",
	"src",
	"workshop-catalog"
);
/** Which file each mission is in, for the plugin (renown/mission_files.inc). */
export const MISSION_FILES_CONFIG = join(
	ROOT,
	"game",
	"tf",
	"addons",
	"sourcemod",
	"configs",
	"renown_mission_files.cfg"
);
export const POPULATION_DIR = join(ROOT, "game", "tf", "scripts", "population");
export const IMAGE_DIR = join(
	ROOT,
	"apps",
	"web",
	"public",
	"assets",
	"maps",
	"workshop"
);
export const CACHE_DIR = join(ROOT, ".cache", "workshop");

export const TF2_APP_ID = 440;
export const MAX_POPFILE_BYTES = 2_000_000;
export const MAX_ARCHIVE_BYTES = 700_000_000;
export const MAX_IMAGE_BYTES = 4_000_000;
export const USER_AGENT = "renown-workshop-import";
export const SAFE_NAME = /^[a-z0-9][a-z0-9_.+-]*$/;
// The API takes map names of these characters only.
export const MAP_NAME = /^[a-z0-9_]{1,64}$/;
export const WORKSHOP_ID = /^\d{6,20}$/;
// Authors pack their missions in different folders, so any .pop file counts.
export const POP_ENTRY = /(^|\/)([^/]+)\.pop$/i;
export const WORKSHOP_COPY = /(^|\/)population\/workshop\//i;
export const BSP_ENTRY = /(^|\/)([^/]+)\.bsp$/i;
export const LINK = /https?:\/\/[^\s[\]"<>]+/g;
/** One person under "Created by": their account number, then their name. */
export const CREATOR_BLOCK =
	/class="friendBlock [^>]*data-miniprofile="(\d+)".*?class="friendBlockContent">\s*([^<]*?)\s*<br>/gs;
/** Added to an account number it makes the 64-bit Steam ID. */
export const STEAM_ID_BASE = 76_561_197_960_265_728n;
export const SSR_DATA =
	/<script type="application\/json" id="valve-ssr-data"[^>]*>(.*?)<\/script>/s;
export const MAP_TITLE_NOISE = /\b(mvm|\(mvm\))\b|[_]/gi;
export const SPACES = /\s+/g;

export interface MissionNote {
	author?: string;
	/** What the author calls the mission, when its file name does not say. */
	difficulty?: MvmMissionDifficulty;
	name?: string;
}

export interface MissionSource {
	/** An archive a person downloaded by hand, relative to the repo root. */
	file?: string;
	/** What the source says about using its files, in its own words. */
	licence: string;
	/** The link the author publishes for the missions. */
	link?: string;
	/** Names, authors and difficulties of single missions, by the name of the
	 * population file in the archive. */
	notes?: Record<string, MissionNote>;
	/** Take only these population files; absent means all of them. */
	only?: string[];
	/** True when the missions are inside the map file and need no link. */
	packed?: boolean;
}

export interface WorkshopAuthor {
	name: string;
	steamId: string;
}

export interface MapSource {
	/** The season the map joins, such as "season-0". */
	addedIn: string;
	/** Who made the map, when the Workshop page does not say it right. */
	authors?: WorkshopAuthor[];
	label?: string;
	/** The map's file name on the Workshop, without ".bsp". */
	mapId?: string;
	missions: MissionSource;
	workshopId: string;
}

export interface Sources {
	maps: MapSource[];
}

export interface SteamItem {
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

export interface Options {
	command: "check" | "discover" | "icons" | "import";
	dryRun: boolean;
	limit: number;
	steamcmd: string | null;
	/** The TF2 files store (tools/tf-assets), for icons. */
	store: string | null;
}

export function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

export function parseOptions(args: readonly string[]): Options {
	const options: Options = {
		command: "import",
		dryRun: false,
		limit: 30,
		steamcmd: null,
		store: null,
	};
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (
			arg === "discover" ||
			arg === "import" ||
			arg === "check" ||
			arg === "icons"
		) {
			options.command = arg;
		} else if (arg === "--dry-run") {
			options.dryRun = true;
		} else if (arg === "--steamcmd") {
			options.steamcmd = args[++index] ?? fail("Missing path for --steamcmd");
		} else if (arg === "--store") {
			options.store = args[++index] ?? fail("Missing path for --store");
		} else if (arg === "--limit") {
			options.limit = Number(args[++index]);
			if (!(Number.isInteger(options.limit) && options.limit > 0)) {
				fail("--limit needs a whole number above 0");
			}
		} else {
			fail(`Unknown argument ${arg}. Commands: discover, import, icons, check.
Options: --steamcmd <steamcmd.exe> (read each map's file name from Steam),
--limit <count> (discover), --store <folder> (icons: the TF2 files store),
--dry-run (import and icons: write nothing).`);
		}
	}
	return options;
}

export async function readSources(): Promise<Sources> {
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
