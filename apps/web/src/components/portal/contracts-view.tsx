"use client";

// Contracts: the ConTracker first, its map holding the daily orders, the
// weekly operations and the live community boss, whose card opens the whole
// fight in a dialog (community/community-goal-board.tsx); then the contract
// cards in their drawer; filter and sort the Mission contracts, pick one from the list,
// read its objective and pay on the sheet, and follow the season contracts
// under it. The holiday event's contracts have their own tab
// (season-event-view.tsx).

import type { PortalSnapshot } from "@renown/game-data";

import { CommunityGoalBoard } from "../community/community-goal-board";
import { ClassMasteryBoard } from "./class-mastery";
import { ContractRotationBoard } from "./contract-rotation-board";
import { MissionContracts } from "./contracts-view-missions";
import { SeasonContracts } from "./contracts-view-season";
import { DailyDutyBoard } from "./daily-duty";
import { AuthStrip } from "./shared";
import { WeaponMasteryBoard } from "./weapon-mastery";

export function ContractsView({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	return (
		<div className="rn-view">
			{authenticated ? null : <AuthStrip what="track your contracts" />}
			<CommunityGoalBoard>
				{(goal) => (
					<ContractRotationBoard
						authenticated={authenticated}
						goal={goal}
						snapshot={snapshot}
					/>
				)}
			</CommunityGoalBoard>
			<DailyDutyBoard
				authenticated={authenticated}
				name={snapshot.profile.displayName}
			/>
			<MissionContracts authenticated={authenticated} snapshot={snapshot} />
			<ClassMasteryBoard authenticated={authenticated} snapshot={snapshot} />
			<WeaponMasteryBoard authenticated={authenticated} />
			<SeasonContracts authenticated={authenticated} snapshot={snapshot} />
		</div>
	);
}
