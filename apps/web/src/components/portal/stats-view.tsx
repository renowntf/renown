"use client";

// Stats: find a merc, read the leaderboards, see the latest runs, the MvM
// scoreboard totals, your achievements and your classes and weapons. Time trials and the map wall
// live on Records alone; the old /stats#records and /stats#maps addresses
// open them there while that page is open, and stay on Stats while it is not.
//
// Each sub-tab shows only while a board on it has rows (game-data
// board-views.ts, board-gate.tsx); an address that names a closed one opens
// the first open one. The boards: stats-leaderboards.tsx, stats-side.tsx.

import {
	type PortalSnapshot,
	pickerShown,
	pickShown,
	type StatsSubTab,
} from "@renown/game-data";
import { type ReactNode, useEffect, useState } from "react";

import { useWayIn } from "../board-gate";
import { useStatsTabs } from "./stats-tabs";
import { goTo } from "./store-nav";

export const ACHIEVEMENTS_HASH = "#achievements";
export const CLASSES_HASH = "#classes";
export const MVM_HASH = "#mvm";

/** Old Stats addresses for what now lives on Records alone. */
const MOVED_TO_RECORDS: Readonly<Record<string, string>> = {
	"#maps": "/records/map",
	"#records": "/records",
};

/** The Records address an old Stats hash names, or null for a Stats one. */
export function movedToRecords(hash: string): string | null {
	return MOVED_TO_RECORDS[hash] ?? null;
}

const PAGE_HASH: Record<StatsSubTab, string> = {
	achievements: ACHIEVEMENTS_HASH,
	boards: "",
	classes: CLASSES_HASH,
	mvm: MVM_HASH,
};

const LABELS: Record<StatsSubTab, string> = {
	achievements: "Achievements",
	boards: "Leaderboards",
	classes: "Classes and weapons",
	mvm: "MvM stats",
};

/** The boards tab's name while it holds no leaderboard, only Right now and
 *  Latest runs. */
const ACTIVITY_LABEL = "Activity";

function pageOfHash(hash: string): StatsSubTab {
	const found = (Object.keys(PAGE_HASH) as StatsSubTab[]).find(
		(page) => PAGE_HASH[page] !== "" && PAGE_HASH[page] === hash
	);
	return found ?? "boards";
}

export function StatsView({
	achievements,
	authenticated,
	boards,
	classes,
	mvm,
	snapshot,
}: {
	/** Your achievements, shown under "Achievements". */
	achievements: ReactNode;
	authenticated: boolean;
	/** The Leaderboards sub-tab. */
	boards: ReactNode;
	/** Your class and weapon levels, under "Classes and weapons". */
	classes: ReactNode;
	/** The MvM scoreboard totals, under "MvM stats". */
	mvm: ReactNode;
	snapshot: PortalSnapshot;
}) {
	const [wanted, setWanted] = useState<StatsSubTab>("boards");
	const [moved, setMoved] = useState<string | null>(null);
	const movedOpen = useWayIn(moved);
	const { leaderboards, tabs } = useStatsTabs(snapshot, authenticated);
	const page = pickShown(tabs, wanted);
	// A link to /stats#achievements opens that page; an old link to the time
	// trials or the maps opens them on Records.
	useEffect(() => {
		const fromHash = () => {
			setMoved(movedToRecords(window.location.hash));
			setWanted(pageOfHash(window.location.hash));
		};
		fromHash();
		window.addEventListener("hashchange", fromHash);
		// A board link on Classes and weapons opens its board in place.
		window.addEventListener("popstate", fromHash);
		return () => {
			window.removeEventListener("hashchange", fromHash);
			window.removeEventListener("popstate", fromHash);
		};
	}, []);
	// Records opens only with rows: while it has none, Stats stays.
	useEffect(() => {
		if (moved && movedOpen) {
			window.history.replaceState(null, "", moved);
			goTo(moved);
		}
	}, [moved, movedOpen]);
	function openPage(next: StatsSubTab) {
		setWanted(next);
		const url = `${window.location.pathname}${window.location.search}${PAGE_HASH[next]}`;
		window.history.replaceState(null, "", url);
	}
	if (page === null) {
		return null;
	}
	const screens: Record<StatsSubTab, ReactNode> = {
		achievements,
		boards,
		classes,
		mvm,
	};

	return (
		<div className="rn-view">
			{/* The sub-tabs head the page, under any notice, as on every screen.
			 * With one left there is nothing to choose: its screen is all. */}
			{pickerShown(tabs) ? (
				<div aria-label="Stats" className="it-switch" role="tablist">
					{tabs.map((tab) => (
						<button
							aria-selected={page === tab}
							className={page === tab ? "is-on" : ""}
							data-sound={tab === "boards" ? undefined : "tab"}
							key={tab}
							onClick={() => openPage(tab)}
							role="tab"
							type="button"
						>
							{tab === "boards" && !leaderboards ? ACTIVITY_LABEL : LABELS[tab]}
						</button>
					))}
				</div>
			) : null}
			{screens[page]}
		</div>
	);
}
