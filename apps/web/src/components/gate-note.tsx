"use client";

// One line for pages that are otherwise plain HTML, such as the Season 0 page:
// while play is shut it gives the server status line (game-data
// server-status.ts) and the sign-up count so far. It reads the same gate as
// the Play screen and disappears while the servers are open.

import { serverStatusLine } from "@renown/game-data";

import { useEnlistment } from "./enlistment";

export function GateNote({ className }: { className?: string }) {
	const gate = useEnlistment(null, true);
	const line = serverStatusLine(gate.open);
	if (!line || gate.status === "loading") {
		return null;
	}
	const count =
		gate.recruits && gate.recruits > 0
			? ` ${gate.recruits.toLocaleString("en-US")} mercs have signed up.`
			: "";
	return (
		<p className={className} role="status">
			{line}. <span>Sign-ups</span> are open.{count}
		</p>
	);
}
