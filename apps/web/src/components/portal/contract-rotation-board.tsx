"use client";

// The Contracts tab's tally, in the menu of every page (shell/shell-tabs.tsx).
// The boards behind the tab are contract-boards.tsx, apart from it so the
// other pages do not load the ConTracker for a number.

import { dailyDone } from "../contract-rotation";
import { useContractRotation } from "../use-contract-rotation";

/** The Contracts tab's tally: daily orders done today, as "2/3". Nothing
 * when signed out or before the orders load. */
export function ContractsTally({
	authenticated,
	dock = false,
}: {
	authenticated: boolean;
	dock?: boolean;
}) {
	const { rotation } = useContractRotation(authenticated, authenticated);
	if (!(authenticated && rotation) || rotation.daily.contracts.length === 0) {
		return null;
	}
	const done = dailyDone(rotation);
	const total = rotation.daily.contracts.length;
	const label = `${done} of ${total} daily orders done today`;
	return (
		<span
			aria-label={label}
			className={`rot-tally ${dock ? "rot-tally--dock" : ""} ${done >= total ? "is-done" : ""}`}
			role="img"
			title={label}
		>
			{done}/{total}
		</span>
	);
}
