import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SEASON } from "@renown/game-data";

import { readGuidePage } from "./guide-pages";
import { GuideSearch } from "./guide-search";

// The player guide as this API has it: the pages of docs.renown.tf, which the
// server's image carries (infra/dokploy/Dockerfile.server), read once and
// kept. Without them the search finds nothing and people answer.

const PAGES = [
	join(process.cwd(), "apps/fumadocs/content/docs"),
	join(process.cwd(), "../fumadocs/content/docs"),
];

/** "2026-12-01" as "1 December 2026". */
const longDate = (day: string) =>
	new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
		year: "numeric",
	});

const { endDate, startDate } = DEFAULT_SEASON;

/** The tokens the docs site fills in (apps/fumadocs lib/season-now.ts). */
const SEASON_WORDS = {
	"%season-dates%": endDate
		? `${longDate(startDate)} to ${longDate(endDate)}`
		: longDate(startDate),
	"%season%": DEFAULT_SEASON.label,
};

function readGuide(): GuideSearch {
	const folder = PAGES.find((path) => existsSync(path));
	if (!folder) {
		console.warn("Renown has no guide pages: people answer the support chat");
		return new GuideSearch([]);
	}
	const pages = readdirSync(folder)
		.filter((file) => file.endsWith(".mdx"))
		.sort();
	return new GuideSearch(
		pages.flatMap((file) =>
			readGuidePage(
				file.slice(0, -".mdx".length),
				readFileSync(join(folder, file), "utf8"),
				SEASON_WORDS
			)
		)
	);
}

let search: GuideSearch | null = null;

export function guide(): GuideSearch {
	search ??= readGuide();
	return search;
}
