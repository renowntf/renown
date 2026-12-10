"use client";

// The whole community fight in a dialog over the Contracts tab: the boss on
// its stage, its bar, the orders that help, the vote, the feed, your damage,
// the reward tiers, the top mercs and the phases (community-view.tsx). The
// boss card at the head of Contracts opens it; so does the address
// /contracts#community-goal (goal-address.ts), which every link to the fight
// and the old /community page lead to. Closing it, by the X, the backdrop or
// Escape, takes the hash off the address.
//
// Drawn on the page's body (as a robot's file is, robot-dossier.tsx), so no
// screen's layout or stacking can clip it.

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { closePassOnEscape } from "../portal/pass-escape";
import { playSound } from "../sound";
import { CommunityView } from "./community-view";
import type { CommunityGoalEntry, CommunityLoad } from "./use-community-goals";

import "../../styles/community/dialog.css";

export function CommunityGoalDialog({
	goals,
	load,
	onClose,
	vote,
}: {
	goals: readonly CommunityGoalEntry[];
	load: CommunityLoad;
	onClose: () => void;
	vote: (goalId: string, optionId: string) => Promise<boolean>;
}) {
	const titleId = useId();
	const panel = useRef<HTMLElement>(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	// Escape closes the fight and nothing else (pass-escape.ts); the page
	// under it stops scrolling while it is open; focus starts on the panel.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			closePassOnEscape(event, () => {
				playSound("panel-close");
				closeRef.current();
			});
		}
		window.addEventListener("keydown", onKey);
		const { overflow } = document.body.style;
		document.body.style.overflow = "hidden";
		panel.current?.focus({ preventScroll: true });
		return () => {
			window.removeEventListener("keydown", onKey);
			document.body.style.overflow = overflow;
		};
	}, []);

	return createPortal(
		<div className="rn-app cgd-back">
			<button
				aria-label="Close the community goal"
				className="cgd-back__shade"
				data-sound="panel-close"
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<section
				aria-labelledby={titleId}
				aria-modal="true"
				className="cgd"
				data-testid="community-goal-dialog"
				ref={panel}
				role="dialog"
				tabIndex={-1}
			>
				<button
					aria-label="Close"
					className="cgd__close"
					data-sound="panel-close"
					data-testid="community-goal-close"
					onClick={onClose}
					type="button"
				>
					<span aria-hidden="true">×</span>
				</button>
				<CommunityView
					goals={goals}
					load={load}
					titleId={titleId}
					vote={vote}
				/>
			</section>
		</div>,
		document.body
	);
}
