"use client";

// Contracts: filter and sort the Mission contracts, pick one from the list,
// read its objective and pay on the sheet, and follow the season contracts
// under it.

import type { PortalSnapshot } from "@renown/game-data";

import { ClassMasteryBoard } from "./class-mastery";
import { ContractRotationBoard } from "./contract-rotation-board";
import { MissionContracts } from "./contracts-view-missions";
import { SeasonContracts } from "./contracts-view-season";
import { DailyDutyBoard } from "./daily-duty";
import { AuthStrip } from "./shared";
import { SmissmasBoard } from "./smissmas-board";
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

			<ContractRotationBoard authenticated={authenticated} />
			<DailyDutyBoard
				authenticated={authenticated}
				name={snapshot.profile.displayName}
			/>
			<MissionContracts authenticated={authenticated} snapshot={snapshot} />
			<ClassMasteryBoard authenticated={authenticated} snapshot={snapshot} />
			<WeaponMasteryBoard authenticated={authenticated} />
			<SmissmasBoard authenticated={authenticated} snapshot={snapshot} />
			<SeasonContracts authenticated={authenticated} snapshot={snapshot} />
		</div>
	);
}
