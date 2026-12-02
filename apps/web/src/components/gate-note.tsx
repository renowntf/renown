"use client";

// One line for pages that are otherwise plain HTML, such as the Season 0 page:
// while play is shut it says sign-ups are open and the servers are not, with
// the count so far. It reads the same gate as the Play screen and disappears
// once the servers open.

import { useEnlistment } from "./enlistment";

export function GateNote({ className }: { className?: string }) {
	const gate = useEnlistment(null, true);
	if (gate.open || gate.status === "loading") {
		return null;
	}
	const count =
		gate.recruits && gate.recruits > 0
			? ` ${gate.recruits.toLocaleString("en-US")} mercs have signed up.`
			: "";
	return (
		<p className={className} role="status">
			Sign-ups are open. The servers open later in Season 0.{count}
		</p>
	);
}
