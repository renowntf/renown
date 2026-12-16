// The discover command: lists popular Mann vs. Machine maps on the Workshop
// that are not in the sources yet.

import { missionDownloadLink } from "../../packages/game-data/src/workshop-popfile";
import {
	fail,
	LINK,
	type Options,
	readSources,
	SSR_DATA,
	type SteamItem,
	TF2_APP_ID,
} from "./config";
import { fetchBytes, steamItems } from "./steam";

export interface BrowseResult extends SteamItem {
	results?: unknown;
}

export function collectBrowseResults(node: unknown, found: SteamItem[]): void {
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

/** True for a link to imgur.com or one of its subdomains (images, not maps). */
function isImgur(link: string): boolean {
	try {
		const host = new URL(link).hostname;
		return host === "imgur.com" || host.endsWith(".imgur.com");
	} catch {
		return false;
	}
}

export async function runDiscover(options: Options): Promise<void> {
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
			if (target.kind === "download" && !isImgur(link)) {
				console.log(`    link: ${link}`);
			} else if (target.kind === "manual" && link.includes("tf2maps")) {
				console.log(`    by hand: ${link} (${target.reason})`);
			}
		}
	}
}
