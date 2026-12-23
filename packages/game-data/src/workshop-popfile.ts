// Reads what the Workshop import tool needs out of a community population
// file and out of the links mission authors publish. Everything here works on
// plain text, so it is tested without a network or a game install.

import type { MvmMissionDifficulty } from "./mvm-missions";

export interface PopfileSummary {
	/** Other population files this one loads with "#base", lower case. */
	bases: readonly string[];
	/** True when at least one wave sends a Tank. */
	hasTank: boolean;
	/** The number of "Wave" blocks in the schedule; 0 for a template file. */
	waves: number;
}

const COMMENT = /\/\/[^\n]*/g;
const TOKEN = /"([^"]*)"|([{}])|([^\s{}"]+)/g;
const POP_EXTENSION = /\.pop$/;

function tokens(text: string): string[] {
	const found: string[] = [];
	for (const match of text.replaceAll(COMMENT, "").matchAll(TOKEN)) {
		found.push(match[1] ?? match[2] ?? match[3] ?? "");
	}
	return found;
}

/**
 * Counts the waves of a population file and lists the files it builds on. A
 * file of robot templates has no waves. Returns null for text whose braces do
 * not match, which no game server can load.
 */
export function summarizePopfile(text: string): PopfileSummary | null {
	const list = tokens(text);
	const bases: string[] = [];
	let depth = 0;
	let waves = 0;
	let hasTank = false;
	for (let index = 0; index < list.length; index++) {
		const token = list[index] ?? "";
		const next = list[index + 1];
		if (token === "{") {
			depth++;
		} else if (token === "}") {
			depth--;
			if (depth < 0) {
				return null;
			}
		} else if (depth === 0 && token.toLowerCase() === "#base" && next) {
			bases.push(next.toLowerCase().replace(POP_EXTENSION, ""));
			index++;
		} else if (next === "{") {
			const name = token.toLowerCase();
			if (depth === 1 && name === "wave") {
				waves++;
			} else if (depth >= 2 && name === "tank") {
				hasTank = true;
			}
		}
	}
	if (depth !== 0) {
		return null;
	}
	return { bases, hasTank, waves };
}

/** Population files that ship with TF2 itself, so "#base" always finds them. */
export const STOCK_BASE_POPFILES: ReadonlySet<string> = new Set([
	"robot_standard",
	"robot_giant",
	"robot_gatebot",
]);

const DIFFICULTY_WORDS: Readonly<Record<string, MvmMissionDifficulty>> = {
	adv: "advanced",
	advanced: "advanced",
	exp: "expert",
	expert: "expert",
	int: "intermediate",
	intermediate: "intermediate",
	ngt: "nightmare",
	nightmare: "nightmare",
	nor: "normal",
	norm: "normal",
	normal: "normal",
};
const DIFFICULTY_TOKEN = /^([a-z]+?)(\d*)$/;

/** The part of a population file's name after the map's name, in words. */
export function popfileSuffixTokens(popfile: string, mapId: string): string[] {
	const name = popfile.toLowerCase();
	const suffix = name.startsWith(mapId.toLowerCase())
		? name.slice(mapId.length)
		: name;
	return suffix.split("_").filter((token) => token.length > 0);
}

function difficultyOfToken(
	token: string
): { difficulty: MvmMissionDifficulty; number: string } | null {
	const match = DIFFICULTY_TOKEN.exec(token);
	const difficulty = match?.[1] ? DIFFICULTY_WORDS[match[1]] : undefined;
	return difficulty ? { difficulty, number: match?.[2] ?? "" } : null;
}

/**
 * The difficulty a population file's name states, the way Valve names its
 * own: "_advanced2", "_exp_...", and no word at all for the normal mission.
 * Words inside the map's own name do not count.
 */
export function difficultyFromPopfileName(
	popfile: string,
	mapId: string
): MvmMissionDifficulty {
	for (const token of popfileSuffixTokens(popfile, mapId)) {
		const found = difficultyOfToken(token);
		if (found) {
			return found.difficulty;
		}
	}
	return "normal";
}

const DIFFICULTY_LABELS: Readonly<Record<MvmMissionDifficulty, string>> = {
	advanced: "Advanced",
	expert: "Expert",
	intermediate: "Intermediate",
	nightmare: "Nightmare",
	normal: "Normal",
};

/**
 * A name for a mission whose author's name for it is not on record. A file
 * name that spells a title gives that title ("adv_timber_takedown" is "Timber
 * Takedown"). Any other gets the map's label, the difficulty and the number
 * in the file name, such as "Giza Advanced 2".
 */
export function fallbackMissionName(
	popfile: string,
	mapId: string,
	mapLabel: string,
	difficulty: MvmMissionDifficulty
): string {
	const words: string[] = [];
	let number = "";
	for (const token of popfileSuffixTokens(popfile, mapId)) {
		const found = difficultyOfToken(token);
		if (found) {
			number = found.number;
		} else {
			words.push(token.charAt(0).toUpperCase() + token.slice(1));
		}
	}
	if (words.length >= 2) {
		return words.join(" ");
	}
	const parts = [mapLabel, ...words, DIFFICULTY_LABELS[difficulty]];
	if (number && number !== "1") {
		parts.push(number);
	}
	return parts.join(" ");
}

export type MissionLink =
	| { kind: "download"; url: string }
	| { kind: "manual"; reason: string };

const DRIVE_FILE = /^\/file\/d\/([\w-]+)/;
const STEAM_HOST = /(^|\.)steamcommunity\.com$/;

/**
 * Turns the link a mission author publishes into one a script can download,
 * or says why a person has to fetch that file by hand.
 */
export function missionDownloadLink(link: string): MissionLink {
	let url: URL;
	try {
		url = new URL(link);
	} catch {
		return { kind: "manual", reason: "not a link" };
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") {
		return { kind: "manual", reason: "not a web link" };
	}
	url.protocol = "https:";
	const host = url.hostname.toLowerCase();
	if (host === "drive.google.com") {
		const id = DRIVE_FILE.exec(url.pathname)?.[1] ?? url.searchParams.get("id");
		if (!id) {
			return { kind: "manual", reason: "a Google Drive folder, not a file" };
		}
		return {
			kind: "download",
			url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
		};
	}
	if (host === "www.dropbox.com" || host === "dropbox.com") {
		url.searchParams.set("dl", "1");
		return { kind: "download", url: url.toString() };
	}
	if (host === "tf2maps.net" || host.endsWith(".tf2maps.net")) {
		return {
			kind: "manual",
			reason: "TF2Maps asks every visitor to pass a browser check",
		};
	}
	if (STEAM_HOST.test(host)) {
		return { kind: "manual", reason: "a Steam page, not a file" };
	}
	return { kind: "download", url: url.toString() };
}
