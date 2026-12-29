import { DEFAULT_PLAYLIST_ID } from "@renown/game-data";
import type { Metadata } from "next";
import { connection } from "next/server";

import { GoalsSeedProvider } from "@/components/community/goals-seed";
import { GameJsonLd } from "@/components/json-ld";
import { lobbyPhoto } from "@/components/map-photos";
import { PlaySeedProvider } from "@/components/play-seed";
import RenownPortal from "@/components/renown-portal";
import { readGoalsSeed } from "@/lib/goals-seed-server";
import { readPlaySeed } from "@/lib/play-seed-server";
import {
	pageMeta,
	SITE_DESCRIPTION,
	SITE_NAME,
	SITE_TAGLINE,
} from "@/lib/site";

const TITLE = `${SITE_NAME}: ${SITE_TAGLINE}`;

export const metadata: Metadata = {
	...pageMeta({
		description: SITE_DESCRIPTION,
		path: "/",
		shareTitle: SITE_NAME,
		title: SITE_NAME,
	}),
	title: { absolute: SITE_NAME },
};

// Drawn on each request, so the lobby itself is in the first HTML at the
// time it is asked for (renown-portal.tsx serverNow): a phone shows it
// before any script has run, not a loading screen until the scripts are in.
export default async function Page() {
	await connection();
	const now = Date.now();
	// The boss card and the order sheet in the first HTML
	// (community/goals-seed.tsx, play-seed.tsx).
	const [goals, seed] = await Promise.all([readGoalsSeed(), readPlaySeed()]);
	return (
		<>
			<GameJsonLd />
			<GoalsSeedProvider goals={goals}>
				<PlaySeedProvider seed={seed}>
					<RenownPortal
						heading={TITLE}
						lobbyPhoto={lobbyPhoto(DEFAULT_PLAYLIST_ID, new Date(now))}
						serverNow={now}
					/>
				</PlaySeedProvider>
			</GoalsSeedProvider>
		</>
	);
}
