import { cardApiPath, parseCard } from "@/lib/discord-card";
import { ogCard } from "@/lib/og";
import { readApi } from "@/lib/server-api";

// The picture under a Renown bot answer in Discord: the API's words for one
// card (rank, profile, stats, a class, a board or a Locker), drawn in the
// site's share card look. The address carries ids only; Discord loads it
// again every five minutes (apps/discord/src/card-request.ts).

export const dynamic = "force-dynamic";

const NOT_FOUND = new Response("No such card", {
	headers: { "Cache-Control": "public, max-age=60" },
	status: 404,
});

export async function GET(request: Request): Promise<Response> {
	const path = cardApiPath(new URL(request.url).searchParams);
	const card = path ? await readApi(path, parseCard) : null;
	if (!card) {
		return NOT_FOUND.clone();
	}
	const image = await ogCard(card);
	image.headers.set("Cache-Control", "public, max-age=300");
	return image;
}
