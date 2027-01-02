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
// (season-event-view.tsx). Most tabs are chunks of their own
// (lazy-contracts.ts).

import type { PortalSnapshot } from "@renown/game-data";
import { type MouseEvent, useCallback, useDeferredValue } from "react";

import { CommunityBossHealth } from "../community/community-boss-health";
import { type PortalRecord, recordFailed } from "../record-state";
import { NewMark } from "../shell/new-mark";
import { scopesNew, useMarks } from "../shell/new-marks";
import { useTabSlide } from "../tab-slide";
import { ConTrackerDesk, ContractDrawerBoard } from "./contract-boards";
import { ContractsTally } from "./contract-rotation-board";
import {
	CONTRACTS_TAB_LABELS,
	CONTRACTS_TABS,
	type ContractsTab,
} from "./contracts-place";
import { SeasonContracts } from "./contracts-view-season";
import {
	CommunityGoalBoard,
	DailyDutyBoard,
	MasteryBoards,
	MissionContracts,
} from "./lazy-contracts";
import { RecordWait } from "./record-wait";
import { AuthStrip } from "./shared";
import { useContractsPlace } from "./use-contracts-place";

export function ContractsView({
	authenticated,
	initialTab,
	record,
	snapshot,
}: {
	authenticated: boolean;
	/** The tab drawn before the address is read (tests render each one). */
	initialTab?: ContractsTab;
	record: PortalRecord;
	snapshot: PortalSnapshot;
}) {
	const [tab, go] = useContractsPlace(initialTab);
	// The row of tabs answers a press at once; the wall keeps the last tab
	// until the new one's code is there, so nothing on it jumps or goes blank.
	const shown = useDeferredValue(tab);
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

	const slide = useTabSlide({ ids: CONTRACTS_TABS, onPick: go, value: shown });

	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="track your contracts" />}
			<div className="cx" data-tab={tab}>
				<header className="cx-top">
					<div
						aria-label="Contracts"
						className="rn-strip cx-tabs"
						ref={slide.row}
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
				{slide.shown.map((entry) => (
					<section
						aria-label={CONTRACTS_TAB_LABELS[entry]}
						className="cx-stage"
						data-section={entry}
						id={entry === slide.open ? "cx-panel" : undefined}
						key={entry}
						role="tabpanel"
						{...slide.pane(entry)}
					>
						<ContractsPanel
							authenticated={authenticated}
							record={record}
							snapshot={snapshot}
							tab={entry}
						/>
					</section>
				))}
			</div>
		</div>
	);
}

function ContractsPanel({
	authenticated,
	record,
	snapshot,
	tab,
}: {
	authenticated: boolean;
	record: PortalRecord;
	snapshot: PortalSnapshot;
	tab: ContractsTab;
}) {
	const counted = authenticated && record.state === "ready";
	// Stands in for the contracts the snapshot counts, until it holds the
	// merc's own counts. The other tabs ask the API for their own.
	const wait =
		authenticated && !counted ? <RecordWait record={record} /> : null;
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
				wait ?? (
					<MissionContracts authenticated={authenticated} snapshot={snapshot} />
				)
			);
		case "mastery":
			return (
				<MasteryBoards
					authenticated={authenticated}
					snapshot={snapshot}
					wait={wait}
				/>
			);
		case "season":
			return (
				wait ?? (
					<SeasonContracts authenticated={authenticated} snapshot={snapshot} />
				)
			);
		default:
			return (
				<>
					{recordFailed(record.state) ? wait : null}
					<ConTrackerDesk
						authenticated={authenticated}
						counted={counted}
						snapshot={snapshot}
					/>
				</>
			);
	}
}
