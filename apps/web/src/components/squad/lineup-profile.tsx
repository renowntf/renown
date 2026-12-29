"use client";

// The way from a merc in the lineup to their profile. On a plate or a tag
// that has no menu the name is the link. Where the whole plate opens a menu
// (promote, kick, leave) the menu has the profile as its first line, so the
// press on the plate stays what it was. A bot, and a merc with no records
// page, has neither (board-gate.tsx).

import { leavingPage } from "@renown/ui/lib/drawer-stack";
import { useContext } from "react";

import { useWayIn } from "../board-gate";
import { CosmeticName } from "../cosmetics/profile-card";
import type { CardLook } from "../cosmetics/types";
import { RecordsLink, RecordsNav } from "../portal/records-parts";
import { recordsHref } from "../records-routes";
import type { LineupAction, LineupMerc } from "./lineup-types";

/** Where the merc's name leads, or null for one without a Steam id. */
function profileOf(merc: LineupMerc): string | null {
	return merc.steamId
		? recordsHref({ kind: "player", steamId: merc.steamId })
		: null;
}

function hasMenu(merc: LineupMerc): boolean {
	return merc.actions !== undefined && merc.actions.length > 0;
}

/** The merc's name and title: the link to their profile, unless the plate
 * around it is a menu. */
export function MercName({
	look,
	merc,
}: {
	look: CardLook;
	merc: LineupMerc;
}) {
	const href = profileOf(merc);
	const name = <CosmeticName look={look} />;
	return href && !hasMenu(merc) ? (
		<RecordsLink className="sq-name" href={href}>
			{name}
		</RecordsLink>
	) : (
		name
	);
}

/** The lines of the merc's menu, their profile first. None at all when the
 * plate has no menu: the name is the link then. */
export function useMercActions(
	merc: LineupMerc
): readonly LineupAction[] | undefined {
	const navigate = useContext(RecordsNav);
	const href = hasMenu(merc) ? profileOf(merc) : null;
	const open = useWayIn(href);
	if (!(href && open && merc.actions)) {
		return merc.actions;
	}
	return [
		{
			key: `profile:${merc.key}`,
			label: "Open profile",
			run: () => {
				if (navigate) {
					navigate(href);
					return;
				}
				// No portal around the lineup: an ordinary page load. The phone's
				// drawer keeps its history entry until that page is here.
				leavingPage();
				window.location.assign(href);
			},
		},
		...merc.actions,
	];
}
