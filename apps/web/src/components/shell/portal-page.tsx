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
	hydrated: boolean;
	/** True while the signed-in player is in a match. */
	live: boolean;
	/** Party notices and notification cards, over the screen. */
	notices: ReactNode;
	onBack: () => void;
	ready: boolean;
	tab: PortalTab;
	/** Which way the screen came in (use-screen-turn.ts). */
	turn: ScreenTurn;
}

export function PortalPage({
	children,
	hydrated,
	live,
	notices,
	onBack,
	ready,
	tab,
	turn,
}: PortalPageProps) {
	const board = tab === "portal";
	return (
		<div className="rn-page" data-turn={turn}>
			{/* No painted head and no big title: the lit tab already names the
			    screen. The line holds only the mission board's way back, and is
			    empty on every other screen. */}
			<div className="rn-scene">
				{board ? (
					<button className="rn-btn rn-btn--sm" onClick={onBack} type="button">
						<span>
							<kbd className="rn-key">Esc</kbd> Back to the lobby
						</span>
					</button>
				) : null}
				{board && live ? <p>You are deployed</p> : null}
				<h1 className="rn-scene__name">
					{board ? "Missions" : SCENES[tab].title}
				</h1>
			</div>
			<div className="rn-page__scroll" {...screenScrollProps}>
				{hydrated ? <AnnouncementBanner /> : null}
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
