import { SERVER_REGION_IDS } from "@renown/game-data";
import { z } from "zod";

/** What a heartbeat says about where its server runs. */
export const serverPlaceFields = {
	// The region its runs count for with the Warlords (honors-store.ts), for a
	// server on none of the locations below. The queue and the ping limits
	// never read it. A region this build does not know counts as none.
	honorRegion: z.enum(SERVER_REGION_IDS).optional().catch(undefined),
	// Where the server runs, an Alchemy location id such as "fsn1"
	// (game-data regions.ts). Optional: an older plugin sends none.
	location: z
		.string()
		.regex(/^[a-z0-9-]{1,16}$/)
		.optional(),
	// An HTTPS URL on the game host that answers 204, to time a ping. One that
	// is set wrong costs the server its ping, not its whole report.
	pingUrl: z
		.string()
		.max(256)
		.regex(
			/^https:\/\/[A-Za-z0-9.-]{1,200}(?::[0-9]{1,5})?\/[A-Za-z0-9._~/-]*$/
		)
		.optional()
		.catch(undefined),
};
