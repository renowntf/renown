"use client";

// The blocks of a records page that come from several answers. They show
// together once those are in, so none of them pushes the others down. Until
// then they are laid out unseen, and bars hold a window's height
// (styles/timer/merc-records.css). For a merc's page and a mission's board.

import { type ReactNode, useState } from "react";

import { useBoardKinds } from "../records-gate-store";
import { SkelLines } from "../skeleton-bars";
import type { TimerLoad } from "../use-timer";
import { useWaitOver } from "../use-wait-over";

const WAIT_BARS = ["34%", "100%", "92%", "100%", "78%"] as const;

/** The answer to draw: while another one is on its way, the one before it. */
export function keptAnswer<T>(
	load: TimerLoad<T> & { previous: T | null }
): T | null {
	return load.status === "loading" ? load.previous : load.data;
}

export function HeldBlocks({
	children,
	ready,
}: {
	children: ReactNode;
	/** The answers the page itself asked for are in. */
	ready: boolean;
}) {
	const { answered } = useBoardKinds();
	const waitOver = useWaitOver();
	// Once shown the blocks stay, also while another filter loads.
	const [shown, setShown] = useState(false);
	const done = shown || waitOver || (ready && answered);
	if (done && !shown) {
		setShown(true);
	}
	return (
		<div className="rc-blocks" data-waits={done ? undefined : true}>
			{done ? null : (
				<SkelLines
					className="rc-blocks__wait"
					height={48}
					label="Fetching the record"
					widths={WAIT_BARS}
				/>
			)}
			{children}
		</div>
	);
}
