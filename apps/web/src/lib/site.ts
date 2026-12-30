// The site's public address and words, for metadata, share cards, the
// sitemap and structured data. NEXT_PUBLIC_SITE_URL overrides the address on
// a staging host; production is renown.tf.

import { PLAYLISTS } from "@renown/game-data";
import {
	type LinkTargetProps,
	linkTargetProps,
	opensNewTab,
} from "@renown/game-data/own-links";

export const SITE_URL = (
	process.env.NEXT_PUBLIC_SITE_URL ?? "https://renown.tf"
).replace(/\/$/, "");

/**
 * The field manual (apps/fumadocs), served on its own host like Ryu's and
 * Alchemy's docs. renown.tf/docs redirects there (next.config.ts).
 */
export const DOCS_URL = (
	process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.renown.tf"
).replace(/\/$/, "");

/** An absolute address for a page of the field manual, such as "/docs/contracts". */
export function docsUrl(path = "/docs"): string {
	return `${DOCS_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The site and the manual, staging hosts included: one product. */
export const OWN_ORIGINS: readonly string[] = [SITE_URL, DOCS_URL];

/** True only for a third-party site's address (game-data own-links.ts). */
export function leavesSite(href: string | null | undefined): boolean {
	return opensNewTab(href, OWN_ORIGINS);
}

/** target and rel for a link: none for the site and the manual, a new tab
 * for a third-party site. Spread onto the anchor. */
export function linkTarget(href: string | null | undefined): LinkTargetProps {
	return linkTargetProps(href, OWN_ORIGINS);
}

export const SITE_NAME = "Renown";

export const SITE_TAGLINE = "Co-op Mann vs. Machine for Team Fortress 2";

const NUMBER_WORDS = [
	"no",
	"one",
	"two",
	"three",
	"four",
	"five",
	"six",
	"seven",
	"eight",
	"nine",
	"ten",
	"eleven",
	"twelve",
];

/** How many playlists run, as a word ("eight"), so no page's words fall
 *  behind game-data when a playlist is added. */
export const PLAYLIST_COUNT_WORD =
	NUMBER_WORDS[PLAYLISTS.length] ?? String(PLAYLISTS.length);

/** Every playlist by name, "Missions, Expeditions, ... and Gauntlet". */
export function playlistNames(joiner: "and" | "or" = "and"): string {
	const labels = PLAYLISTS.map((playlist) => playlist.label);
	return labels.length < 2
		? (labels[0] ?? "")
		: `${labels.slice(0, -1).join(", ")} ${joiner} ${labels.at(-1)}`;
}

/** "Eight" for the start of a sentence. */
export function capitalized(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Search results cut a description near 155 characters. */
export const DESCRIPTION_MAX = 155;

/** Counts the playlists: all ten by name would not fit (DESCRIPTION_MAX). */
export const SITE_DESCRIPTION = `Co-op MvM for Team Fortress 2: ${PLAYLIST_COUNT_WORD} playlists on one schedule, with seasons, contracts, medals and leaderboards.`;

// A sentence ends at a stop and a space, but not at "vs." or "Co.".
const SENTENCE_END = /(?<=[.!?])(?<!\b(?:vs|Co)\.)\s+/;

/**
 * A description that fits in a search result: the lead's sentences in order
 * while they fit (its first always), then each of the extra sentences that
 * still fits.
 */
export function fitDescription(
	lead: string,
	extras: readonly string[] = [],
	max = DESCRIPTION_MAX
): string {
	const [first = "", ...rest] = lead.trim().split(SENTENCE_END);
	let text = first;
	for (const sentence of rest) {
		if (text.length + 1 + sentence.length > max) {
			break;
		}
		text = `${text} ${sentence}`;
	}
	for (const sentence of extras) {
		if (text.length + 1 + sentence.length <= max) {
			text = `${text} ${sentence}`;
		}
	}
	return text;
}

export const SITE_KEYWORDS = [
	"Team Fortress 2",
	"TF2",
	"Mann vs. Machine",
	"MvM",
	"TF2 MvM servers",
	"co-op",
	"TF2 community servers",
	"MvM leaderboards",
	"TF2 speedrun",
	"Renown",
];

/** An absolute address for a path on the site. */
export function siteUrl(path = "/"): string {
	return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The stock maps with a photo in public/assets/maps, for share cards. */
const MAP_PHOTOS = new Set([
	"cp_badlands",
	"cp_foundry",
	"cp_outpost",
	"ctf_2fort",
	"koth_databank_snowy",
	"koth_fjord",
	"koth_viaduct",
	"mvm_bigrock",
	"mvm_coaltown",
	"mvm_decoy",
	"mvm_ghost_town",
	"mvm_mannhattan",
	"mvm_mannworks",
	"mvm_rottenburg",
	"pl_permafrost",
	"pl_upward",
]);

/** Foundry's and Viaduct's .png are overhead plans, so their cards show a
 *  scene from inside the map, like every other map's card. */
const MAP_SCENES: Readonly<Record<string, string>> = {
	cp_foundry: "/assets/maps/cp_foundry-scene.jpg",
	koth_viaduct: "/assets/maps/koth_viaduct-scene.jpg",
};

/** A map's photo for a share card, or undefined for the stock wall. */
export function mapPhoto(mapId: string | null | undefined): string | undefined {
	return mapId && MAP_PHOTOS.has(mapId)
		? (MAP_SCENES[mapId] ?? `/assets/maps/${mapId}.png`)
		: undefined;
}

export interface PageMetaInput {
	description: string;
	/**
	 * False for a page with its own opengraph-image file. Next only uses that
	 * file when the metadata leaves openGraph.images unset, and a page that
	 * sets openGraph without images loses the site's card, so every other
	 * page names the site's card.
	 */
	siteCard?: boolean;
	/** The preview title, when it should differ from "<title> | Renown". */
	shareTitle?: string;
	/** Keep crawlers off a page, such as a private or empty one. */
	noIndex?: boolean;
	path: string;
	title: string;
}

/**
 * The title of a layout with pages under it. A plain title on a layout ends
 * the root's "| Renown" for those pages, so this one hands it on. The root
 * adds it to `default` itself.
 */
export function sectionTitle(title: string) {
	return { default: title, template: `%s | ${SITE_NAME}` };
}

/**
 * A page's title, description, canonical address and the words its link
 * preview shows. The picture comes from the page's own opengraph-image file,
 * or the site's, so it is not set here.
 */
export function pageMeta(input: PageMetaInput) {
	const shareTitle = input.shareTitle ?? `${input.title} | ${SITE_NAME}`;
	const card =
		input.siteCard === false
			? {}
			: {
					images: [
						{
							alt: `${SITE_NAME}: ${SITE_TAGLINE}`,
							height: 630,
							url: "/opengraph-image",
							width: 1200,
						},
					],
				};
	return {
		alternates: { canonical: input.path },
		description: input.description,
		openGraph: {
			description: input.description,
			locale: "en_US",
			...card,
			siteName: SITE_NAME,
			title: shareTitle,
			type: "website" as const,
			url: input.path,
		},
		...(input.noIndex ? { robots: { follow: true, index: false } } : {}),
		title: input.title,
		twitter: {
			card: "summary_large_image" as const,
			description: input.description,
			...card,
			title: shareTitle,
		},
	};
}
