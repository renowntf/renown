"use client";

// Every portal screen but the lobby (shell.css): its name stays put, and the
// screen scrolls under it, never the window.

import type { ReactNode } from "react";

import { AnnouncementBanner } from "../notifications/announcement-banner";
import { SCENES } from "../portal/portal-routes";
import { SkelLines } from "../skeleton-bars";
import { XpromoBanner } from "../xpromo";
import { screenScrollProps } from "./scroll";
import type { PortalTab } from "./shell-tabs";
import type { ScreenTurn } from "./use-screen-turn";

/** A screen before it is ready: a heading's bar over a few rows. */
const SCREEN_WAIT = ["32%", "100%", "100%", "100%", "64%"] as const;

interface PortalPageProps {
	/** The screen itself, once the page is ready. */
	children: ReactNode;
	/** The page's own name for the h1, in place of the tab's. */
	heading?: string;
	hydrated: boolean;
	/** True while the signed-in player is in a match. */
	live: boolean;
	/** Party notices and notification cards, over the screen. */
	notices: ReactNode;
	onBack: () => void;
	ready: boolean;
	/** The queue and live-match bar (queue-status-bar.tsx); null for none. */
	status: ReactNode;
	tab: PortalTab;
	/** Which way the screen came in (use-screen-turn.ts). */
	turn: ScreenTurn;
}

export function PortalPage({
	children,
	heading,
	hydrated,
	live,
	notices,
	onBack,
	ready,
	status,
	tab,
	turn,
}: PortalPageProps) {
	const board = tab === "portal";
	return (
		<div className="rn-page" data-turn={turn}>
			{/* No painted head and no big title: the lit tab already names the
			    screen. The line holds the mission board's way back and the queue
			    bar, and is empty otherwise. */}
			<div className="rn-scene">
				{board ? (
					<button className="rn-btn rn-btn--sm" onClick={onBack} type="button">
						<span>
							<kbd className="rn-key">Esc</kbd> Back to the lobby
						</span>
					</button>
				) : null}
				{board && live ? <p>You are deployed</p> : null}
				{status}
				<h1 className="rn-scene__name">
					{heading ?? (board ? "Missions" : SCENES[tab].title)}
				</h1>
			</div>
			<div className="rn-page__scroll" {...screenScrollProps}>
				{/* Drawn on the server too, so the strip is in place before the
				    screen under it is (no jump when the page's code takes over). */}
				<AnnouncementBanner />
				<div className="rn-page__body">
					{ready ? null : (
						<SkelLines
							height={28}
							label="Opening the screen"
							widths={SCREEN_WAIT}
						/>
					)}
					{/* Shows only while a tentpole runs; closed per campaign. */}
					{hydrated && board ? <XpromoBanner /> : null}
					{notices}
					{ready ? children : null}
				</div>
			</div>
		</div>
	);
}

/** The top of the lobby's stage: its heading for screen readers, and the
 * string lights it wears in winter, one box for each of the bulbs' three
 * frames (styles/smissmas/chrome.css). */
export function StageTop({ heading }: { heading?: string }) {
	return (
		<>
			<h1 className="sr-only">{heading ?? "Renown lobby"}</h1>
			<span aria-hidden="true" className="rn-lights">
				<i />
				<i />
				<i />
			</span>
		</>
	);
}
