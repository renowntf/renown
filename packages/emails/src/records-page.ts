// The link to a merc's records page, /records/player/<steamId>. The site shows
// that page only once the merc has a timed run (the per-board gate) and
// answers 404 before then, so a template links it only when its data says the
// page is open. With the page closed the link and every word that exists only
// for it are left out, and the email reads whole without them.

import { link, seg } from "./kit";
import type { EmailContext } from "./types";

/** What a template needs to link the merc's records page. */
export interface RecordsPageData {
	/**
	 * True only while the merc's records page is open, by the same rule the
	 * site's merc page goes by (GET /api/renown/records/mercs lists the
	 * steamId: it has a timed run). A sender that cannot know (a preview, a
	 * test send) passes false, and the link is left out.
	 */
	recordsPageOpen: boolean;
	/** The merc whose records page it is. */
	steamId: string;
}

/** The records page URL while the page is open, else null. */
export function recordsPageUrl(
	ctx: EmailContext,
	data: Pick<RecordsPageData, "recordsPageOpen"> & {
		steamId?: string | null;
	}
): string | null {
	return data.recordsPageOpen && data.steamId
		? link(ctx, `/records/player/${seg(data.steamId)}`)
		: null;
}
