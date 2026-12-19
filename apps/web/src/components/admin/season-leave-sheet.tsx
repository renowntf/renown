"use client";

// Leaving Season with changes that are not saved: stay, or leave them.

import { StaffQuestion } from "./staff-sheet";

export function SeasonLeaveSheet({
	onLeave,
	onStay,
}: Readonly<{ onLeave: () => void; onStay: () => void }>) {
	return (
		<StaffQuestion
			act="Leave"
			cancel="Stay"
			look="red"
			onAct={onLeave}
			onClose={onStay}
			title="Leave without saving?"
		>
			<p>Your changes to the season are not saved. Leaving drops them.</p>
		</StaffQuestion>
	);
}
