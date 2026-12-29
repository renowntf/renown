"use client";

// The region picker of the boards (game-data region-boards.ts): every region
// by default, or the mercs of one. The choice is in the address (?region=),
// so Back and a shared link keep it. A region is where a merc says they are
// from; a merc who hides their country is in none.
//
// RecordsView names the region of the address on screen; every board under
// it reads it here. A board with no rows is left out whole (board-gate.tsx),
// but a visitor's own pick that finds nobody says so, or the picker would go
// with the board and leave no way back.

import {
	isPlayerRegionId,
	PLAYER_REGIONS,
	type PlayerRegionId,
	playerRegionName,
} from "@renown/game-data";
import { createContext, useContext } from "react";

import { searchWithRegion } from "../records-routes";
import { RecordsNav } from "./records-parts";
import { EmptyState } from "./shared";
import { type DropdownOption, TfDropdown } from "./tf-dropdown";

import "../../styles/region-filter.css";

/** The region of the records address on screen; null is every region. */
export const RecordsRegion = createContext<PlayerRegionId | null>(null);

const ALL = "all";

const OPTIONS: readonly DropdownOption<string>[] = [
	{ label: "All regions", value: ALL },
	...PLAYER_REGIONS.map((region) => ({
		label: region.name,
		value: region.id,
	})),
];

export function RegionPicker() {
	const region = useContext(RecordsRegion);
	const navigate = useContext(RecordsNav);
	return (
		<TfDropdown<string>
			className="rg-pick"
			hideLabel
			label="Region"
			onChange={(value) => {
				const { pathname, search } = window.location;
				const next = isPlayerRegionId(value) ? value : null;
				navigate?.(`${pathname}${searchWithRegion(search, next)}`);
			}}
			options={OPTIONS}
			size="sm"
			value={region ?? ALL}
		/>
	);
}

/** In place of a board's rows, for a picked region with none. */
export function RegionEmpty({ region }: { region: PlayerRegionId }) {
	return <EmptyState title={`No runs yet from ${playerRegionName(region)}`} />;
}
