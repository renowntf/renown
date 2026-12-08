import { OG_CONTENT_TYPE, OG_SIZE, ogCard } from "@/lib/og";

import { loadPassSeason, passOgCard } from "./pass-meta";

export const alt = "The Renown season pass";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

// The pass length is the live season's (pass-meta.ts), read again every
// few minutes with the API cache.
export default async function Image() {
	return ogCard(passOgCard(await loadPassSeason()));
}
