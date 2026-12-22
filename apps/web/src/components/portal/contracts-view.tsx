"use client";

// Contracts, in tabs like the Mann Co. Store's (store-view.tsx), so each kind
// of contract has a screen of its own (contracts-place.ts):
//   ConTracker   the ConTracker, its map holding the daily orders and the
//                weekly operations
//   Community    the community contract: the whole fight against the
//                season's robot, on the wall (community/community-goal-board
//                .tsx), and the boss's health left on the tab
//   Drawer       the contract cards in their drawer, with the rerolls, and
//                today's tally on the tab
//   Daily duty   the time card
//   Missions     filter and sort the missions, pick one from the list, read
//                its objective and pay on the sheet
//   Mastery      class and weapon mastery
//   Season       the season's long contracts
// The holiday event's contracts have their own portal tab
// (season-event-view.tsx).

import type { PortalSnapshot } from "@renown/game-data";
import { type MouseEvent, useCallback, useEffect, useRef } from "react";

import {
	CommunityBossHealth,
	CommunityGoalBoard,
} from "../community/community-goal-board";
import { NewMark } from "../shell/new-mark";
import { scopesNew, useMarks } from "../shell/new-marks";
import { ClassMasteryBoard } from "./class-mastery";
import { ConTrackerDesk, ContractDrawerBoard } from "./contract-boards";
import { ContractsTally } from "./contract-rotation-board";
import {
	CONTRACTS_TAB_LABELS,
	CONTRACTS_TABS,
	type ContractsTab,
} from "./contracts-place";
import { MissionContracts } from "./contracts-view-missions";
import { SeasonContracts } from "./contracts-view-season";
import { DailyDutyBoard } from "./daily-duty";
import { AuthStrip } from "./shared";
import { useContractsPlace } from "./use-contracts-place";
import { WeaponMasteryBoard } from "./weapon-mastery";

export function ContractsView({
	authenticated,
	initialTab,
	snapshot,
}: {
	authenticated: boolean;
	/** The tab drawn before the address is read (tests render each one). */
	initialTab?: ContractsTab;
	snapshot: PortalSnapshot;
}) {
	const [tab, go] = useContractsPlace(initialTab);
	const pick = useCallback(
		(event: MouseEvent<HTMLButtonElement>) => {
			const next = CONTRACTS_TABS.find(
				(entry) => entry === event.currentTarget.dataset.tabId
			);
			if (next) {
				go(next);
			}
		},
		[go]
	);

	// A tab holding a contract new since the merc last looked wears the
	// game's "!", as the contract does (shell/new-marks.ts).
	const marks = useMarks();
	const tabNew: Partial<Record<ContractsTab, boolean>> = {
		drawer: scopesNew(marks, ["orders"]),
		season: scopesNew(marks, ["season-contracts"]),
	};

	// The open tab stays in view in a row of tabs that scrolls on a phone.
	const tabRow = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const row = tabRow.current;
		const open = row?.querySelector<HTMLElement>(`[data-tab-id="${tab}"]`);
		if (row && open && row.scrollWidth > row.clientWidth) {
			const left = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
			row.scrollTo({ behavior: "smooth", left: Math.max(0, left) });
		}
	}, [tab]);

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="track your contracts" />}
			<div className="cx" data-tab={tab}>
				<header className="cx-top">
					<div
						aria-label="Contracts"
						className="rn-strip cx-tabs"
						ref={tabRow}
						role="tablist"
					>
						{CONTRACTS_TABS.map((entry) => (
							<button
								aria-controls="cx-panel"
								aria-selected={entry === tab}
								className="rn-strip__tab cx-tab"
								data-sound="tab"
								data-tab-id={entry}
								data-testid={`contracts-tab-${entry}`}
								key={entry}
								onClick={pick}
								role="tab"
								type="button"
							>
								{CONTRACTS_TAB_LABELS[entry]}
								{entry === "drawer" ? (
									<ContractsTally authenticated={authenticated} />
								) : null}
								{entry === "community" ? <CommunityBossHealth /> : null}
								{tabNew[entry] ? <NewMark className="rn-new--section" /> : null}
							</button>
						))}
					</div>
				</header>
				<section
					aria-label={CONTRACTS_TAB_LABELS[tab]}
					className="cx-stage"
					data-section={tab}
					id="cx-panel"
					role="tabpanel"
				>
					<ContractsPanel
						authenticated={authenticated}
						snapshot={snapshot}
						tab={tab}
					/>
				</section>
			</div>
		</div>
	);
}

function ContractsPanel({
	authenticated,
	snapshot,
	tab,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
	tab: ContractsTab;
}) {
	switch (tab) {
		case "community":
			return <CommunityGoalBoard authenticated={authenticated} />;
		case "drawer":
			return <ContractDrawerBoard authenticated={authenticated} />;
		case "duty":
			return (
				<DailyDutyBoard
					authenticated={authenticated}
					name={snapshot.profile.displayName}
				/>
			);
		case "missions":
			return (
				<MissionContracts authenticated={authenticated} snapshot={snapshot} />
			);
		case "mastery":
			return (
				<>
					<ClassMasteryBoard
						authenticated={authenticated}
						snapshot={snapshot}
					/>
					<WeaponMasteryBoard authenticated={authenticated} />
				</>
			);
		case "season":
			return (
				<SeasonContracts authenticated={authenticated} snapshot={snapshot} />
			);
		default:
			return (
				<ConTrackerDesk authenticated={authenticated} snapshot={snapshot} />
			);
	}
}
