"use client";

// The sources of new things the portal can tell from any screen, so a tab
// wears its "!" before the player opens it (new-marks.ts): the backpack's
// badges, spells and tokens, the Collector's Book's spells, tokens and
// stamps, the season contracts, all from the player's own record, and the
// contract drawer's orders from their API. Screens tell the rest when they
// load what they hold (robot heads, medals, robots, cosmetics, the store).
// Draws nothing; its own chunk, so the lobby does not carry the Book.

import type { PortalSnapshot } from "@renown/game-data";
import { isSmissmasContract } from "@renown/game-data";

import { spellsChapter } from "../portal/collector-book-spells";
import { stampsChapter } from "../portal/collector-book-stamps";
import { tokensChapter } from "../portal/collector-book-tokens";
import {
	backpackThingIds,
	bookThingIds,
	orderThing,
	seasonContractThing,
} from "../portal/new-things";
import { useContractRotation } from "../use-contract-rotation";
import { usePublishScope } from "./new-marks";

export function MarksSources({ snapshot }: { snapshot: PortalSnapshot }) {
	const inventory = snapshot.profile.tokens ?? {};
	usePublishScope("backpack", backpackThingIds(snapshot, inventory));
	usePublishScope("book:spells", bookThingIds(spellsChapter(snapshot)));
	usePublishScope(
		"book:tokens",
		bookThingIds(tokensChapter(snapshot, inventory))
	);
	usePublishScope("book:stamps", bookThingIds(stampsChapter(snapshot, true)));
	usePublishScope(
		"season-contracts",
		// The Smissmas contracts are the holiday tab's, not the Contracts tab's.
		snapshot.seasonContracts
			.filter((contract) => !isSmissmasContract(contract))
			.map((contract) => seasonContractThing(contract.id))
	);
	// The orders the Contracts tab's tally loads and keeps fresh (one shared
	// store): only read here, so they are not asked for twice.
	const { rotation, status } = useContractRotation(true, false);
	usePublishScope(
		"orders",
		rotation && status === "ready"
			? [...rotation.daily.contracts, ...rotation.weekly.contracts].map(
					(contract) => orderThing(contract.id)
				)
			: null
	);
	return null;
}
