"use client";

// The community goal on the Contracts tab: its card at the head of the tab
// (community-goal-card.tsx, "board"), or whatever the caller draws in its
// place (Contracts: the boss node on the ConTracker), and the whole fight in
// a dialog over the tab (community-goal-dialog.tsx). One ask of the API
// feeds both.
//
// The dialog opens from the card, and from the address
// /contracts#community-goal (goal-address.ts): on arrival, on Back and
// Forward, and when a link elsewhere in the portal moves here in place
// (portal/store-nav.ts). Closing it takes the hash off the address, so a
// refresh shows the tab as it was.

import { type ReactNode, useCallback, useEffect, useState } from "react";

import { PORTAL_GO_EVENT } from "../portal/store-nav";
import { CommunityGoalCard } from "./community-goal-card";
import { CommunityGoalDialog } from "./community-goal-dialog";
import { asksForGoal, GOAL_HASH } from "./goal-address";
import type { GoalFeed } from "./goal-card-pick";
import { useCommunityGoals } from "./use-community-goals";

/** The address with the fight's hash put on or taken off, in place. */
function markAddress(open: boolean) {
	const { hash, pathname, search } = window.location;
	if (open === asksForGoal(hash)) {
		return;
	}
	window.history.replaceState(
		window.history.state,
		"",
		`${pathname}${search}${open ? GOAL_HASH : ""}`
	);
}

/** The goal as a caller draws it in place of the card: the feed and the way
 * to open the fight's dialog. */
export interface GoalHandle {
	feed: GoalFeed;
	open: () => void;
}

export function CommunityGoalBoard({
	children,
}: {
	/** Draws the goal in place of the card (Contracts puts it on the
	 * ConTracker, portal/contract-rotation-board.tsx). */
	children?: (goal: GoalHandle) => ReactNode;
} = {}) {
	const { goals, load, vote } = useCommunityGoals();
	const [open, setOpen] = useState(false);

	useEffect(() => {
		const fromAddress = () => setOpen(asksForGoal(window.location.hash));
		// The portal's in-place move updates the address before this hears it
		// (use-portal-nav.ts listens first), but the event names the address
		// too, so read that.
		const fromGo = (event: Event) => {
			const href = (event as CustomEvent<unknown>).detail;
			if (typeof href === "string" && asksForGoal(href)) {
				setOpen(true);
			}
		};
		fromAddress();
		window.addEventListener("hashchange", fromAddress);
		window.addEventListener("popstate", fromAddress);
		window.addEventListener(PORTAL_GO_EVENT, fromGo);
		return () => {
			window.removeEventListener("hashchange", fromAddress);
			window.removeEventListener("popstate", fromAddress);
			window.removeEventListener(PORTAL_GO_EVENT, fromGo);
		};
	}, []);

	const show = useCallback(() => {
		markAddress(true);
		setOpen(true);
	}, []);
	const hide = useCallback(() => {
		markAddress(false);
		setOpen(false);
	}, []);

	return (
		<>
			{children ? (
				children({ feed: { goals, load }, open: show })
			) : (
				<CommunityGoalCard feed={{ goals, load }} onOpen={show} place="board" />
			)}
			{open ? (
				<CommunityGoalDialog
					goals={goals}
					load={load}
					onClose={hide}
					vote={vote}
				/>
			) : null}
		</>
	);
}
