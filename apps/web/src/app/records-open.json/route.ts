import {
	anyPageOpen,
	BOARD_GATE_KEEP_MS,
	BOARD_PAGES,
} from "@renown/game-data";

import { boardKinds, boardPageOpen } from "@/lib/records-gate";

// The per-board gate for other Renown sites (the field manual's top bar and
// footer): { open, pages } as the API's kinds answer it (lib/records-gate.ts),
// on renown.tf itself so they need no API address. `open` is true while any
// page is open; `pages` says it for each board page. Public and the same
// for everyone, so any origin may read it.

export const dynamic = "force-dynamic";

const KEEP_SECONDS = BOARD_GATE_KEEP_MS / 1000;

export async function GET() {
	const kinds = await boardKinds();
	const pages = Object.fromEntries(
		await Promise.all(
			BOARD_PAGES.map(async (page) => [page, await boardPageOpen(page)])
		)
	);
	return Response.json(
		{ open: anyPageOpen(kinds), pages },
		{
			headers: {
				"Access-Control-Allow-Origin": "*",
				"Cache-Control": `public, max-age=${KEEP_SECONDS}, stale-while-revalidate=${KEEP_SECONDS}`,
			},
		}
	);
}
