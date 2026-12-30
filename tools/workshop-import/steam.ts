// What the tool asks Steam: item facts, Workshop page authors and the map
// file through steamcmd.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	BSP_ENTRY,
	CACHE_DIR,
	CREATOR_BLOCK,
	MAP_TITLE_NOISE,
	type SteamItem,
	SPACES,
	STEAM_ID_BASE,
	TF2_APP_ID,
	USER_AGENT,
	type WorkshopAuthor,
} from "./config";

export async function fetchBytes(url: string, maxBytes: number): Promise<Buffer> {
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
export async function steamItems(ids: readonly string[]): Promise<SteamItem[]> {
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

const ENTITIES: Record<string, string> = {
	"&#039;": "'",
	"&#39;": "'",
	"&amp;": "&",
	"&gt;": ">",
	"&lt;": "<",
	"&quot;": '"',
};

/** One pass, so "&amp;lt;" becomes "&lt;", not "<". */
export function decodeEntities(text: string): string {
	return text.replace(
		/&(?:amp|lt|gt|quot|#0?39);/g,
		(entity) => ENTITIES[entity] ?? entity
	);
}

/** The people under "Created by" on the item's Workshop page. */
export async function workshopAuthors(
	workshopId: string
): Promise<WorkshopAuthor[]> {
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
		const authors = new Map<string, WorkshopAuthor>();
		for (const [, account, text] of block.matchAll(CREATOR_BLOCK)) {
			const steamId = String(STEAM_ID_BASE + BigInt(account ?? "0"));
			const name = decodeEntities(text ?? "").trim();
			if (name && !authors.has(steamId)) {
				authors.set(steamId, { name, steamId });
			}
		}
		return [...authors.values()];
	} catch {
		return [];
	}
}

export function cleanLabel(title: string): string {
	return title.replaceAll(MAP_TITLE_NOISE, " ").replaceAll(SPACES, " ").trim();
}

export function sha256(bytes: Buffer): string {
	return createHash("sha256").update(bytes).digest("hex");
}

/** Downloads one Workshop item with steamcmd and returns its map file. */
export async function downloadWorkshopMap(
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
