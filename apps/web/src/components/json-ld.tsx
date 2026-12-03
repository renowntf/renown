// Structured data: the facts a search engine reads to draw a richer result,
// such as the site name over the link and a breadcrumb trail under it.
// Server markup only; nothing here runs in the browser.

import { PLAYLISTS } from "@renown/game-data";

import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, siteUrl } from "@/lib/site";

const BACKSLASH = String.fromCharCode(92);

/** The ids that tie the blocks on a page to one another. */
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;
export const GAME_ID = `${SITE_URL}/#game`;

/** A JSON-LD block. "<" is escaped so a merc's name cannot close the tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
	return (
		<script
			// biome-ignore lint/security/noDangerouslySetInnerHtml: escaped JSON, no markup
			dangerouslySetInnerHTML={{
				__html: JSON.stringify(data).replaceAll("<", `${BACKSLASH}u003c`),
			}}
			type="application/ld+json"
		/>
	);
}

/** Who runs the site and what it is, on every page. */
export function SiteJsonLd() {
	return (
		<JsonLd
			data={{
				"@context": "https://schema.org",
				"@graph": [
					{
						"@id": `${SITE_URL}/#organization`,
						"@type": "Organization",
						logo: siteUrl("/icons/manifest-icon-512.png"),
						name: SITE_NAME,
						url: SITE_URL,
					},
					{
						"@id": `${SITE_URL}/#website`,
						"@type": "WebSite",
						alternateName: "renown.tf",
						description: SITE_DESCRIPTION,
						inLanguage: "en",
						name: SITE_NAME,
						publisher: { "@id": `${SITE_URL}/#organization` },
						url: SITE_URL,
					},
				],
			}}
		/>
	);
}

/** The trail of pages above this one, shown under the link in results. */
export function BreadcrumbJsonLd({
	trail,
}: {
	trail: readonly { name: string; path: string }[];
}) {
	return (
		<JsonLd
			data={{
				"@context": "https://schema.org",
				"@type": "BreadcrumbList",
				itemListElement: trail.map((crumb, index) => ({
					"@type": "ListItem",
					item: siteUrl(crumb.path),
					name: crumb.name,
					position: index + 1,
				})),
			}}
		/>
	);
}

/**
 * What Renown is: a co-op Mann vs. Machine game mode for Team Fortress 2,
 * run by the site itself. Squad sizes come from the playlists; nothing here
 * claims ratings, reviews or player counts.
 */
export function GameJsonLd() {
	const minPlayers = Math.min(...PLAYLISTS.map((entry) => entry.minPlayers));
	const maxPlayers = Math.max(...PLAYLISTS.map((entry) => entry.maxPlayers));
	return (
		<JsonLd
			data={{
				"@context": "https://schema.org",
				"@id": GAME_ID,
				"@type": "VideoGame",
				applicationCategory: "GameApplication",
				author: { "@id": ORGANIZATION_ID },
				description: SITE_DESCRIPTION,
				gamePlatform: "PC",
				genre: "First-person shooter",
				image: siteUrl("/opengraph-image"),
				inLanguage: "en",
				// No isAccessibleForFree: the home page does not say it, and every
				// claim here must be one the page shows.
				// Renown is a game mode built on Team Fortress 2, not a game of its own.
				isBasedOn: {
					"@type": "VideoGame",
					name: "Team Fortress 2",
					sameAs: [
						"https://store.steampowered.com/app/440/",
						"https://en.wikipedia.org/wiki/Team_Fortress_2",
					],
				},
				name: SITE_NAME,
				numberOfPlayers: {
					"@type": "QuantitativeValue",
					maxValue: maxPlayers,
					minValue: minPlayers,
				},
				playMode: "https://schema.org/CoOp",
				publisher: { "@id": ORGANIZATION_ID },
				url: SITE_URL,
			}}
		/>
	);
}

/** A list of pages on the site, such as the playlists, in the order shown. */
export function ItemListJsonLd({
	items,
	name,
}: {
	items: readonly { name: string; path: string }[];
	name: string;
}) {
	return (
		<JsonLd
			data={{
				"@context": "https://schema.org",
				"@type": "ItemList",
				itemListElement: items.map((item, index) => ({
					"@type": "ListItem",
					name: item.name,
					position: index + 1,
					url: siteUrl(item.path),
				})),
				name,
				numberOfItems: items.length,
			}}
		/>
	);
}

/**
 * One page of the site and what it is about, such as a playlist of the game.
 * The description must be words the page shows.
 */
export function WebPageJsonLd({
	description,
	name,
	path,
}: {
	description: string;
	name: string;
	path: string;
}) {
	const url = siteUrl(path);
	return (
		<JsonLd
			data={{
				"@context": "https://schema.org",
				"@id": url,
				"@type": "WebPage",
				// The game block itself is only on the home page, so the reference
				// carries its own type and name.
				about: {
					"@id": GAME_ID,
					"@type": "VideoGame",
					name: SITE_NAME,
					url: SITE_URL,
				},
				description,
				inLanguage: "en",
				isPartOf: { "@id": WEBSITE_ID },
				name,
				url,
			}}
		/>
	);
}
