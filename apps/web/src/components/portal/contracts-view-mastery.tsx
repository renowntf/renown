"use client";

// The Mastery tab of Contracts: class mastery, charged robot mastery and
// weapon mastery, one under the other. One file, so the tab is one chunk
// (lazy-contracts.ts).

import type { PortalSnapshot } from "@renown/game-data";
import type { ReactNode } from "react";

import { ChargeMasteryBoard } from "./charge-mastery";
import { ClassMasteryBoard } from "./class-mastery";
import { WeaponMasteryBoard } from "./weapon-mastery";

export function MasteryBoards({
	authenticated,
	snapshot,
	wait,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
	/** Stands in for the boards the snapshot counts, until it holds the
	 * merc's own counts. Weapon mastery asks the API for its own. */
	wait: ReactNode;
}) {
	return (
		<>
			{wait ?? (
				<>
					<ClassMasteryBoard
						authenticated={authenticated}
						snapshot={snapshot}
					/>
					<ChargeMasteryBoard
						authenticated={authenticated}
						snapshot={snapshot}
					/>
				</>
			)}
			<WeaponMasteryBoard authenticated={authenticated} />
		</>
	);
}
