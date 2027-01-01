"use client";

// The system menu, the one a game opens on Escape: back to the game,
// matchmaking settings, full screen, sound and music levels, snow, low
// performance mode, the manual, Host a Renown
// server, Report a problem, Sign in for a guest, or Admin (staff only),
// Account and Sign out, the pages no tab opens, the keys, how Renown is paid
// for, the small print and the build.
// What a website keeps in a footer lives here, so no screen ends in one.

import { staffRoleOf } from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";

import { keepReturnPath } from "../../lib/return-path";
import { useSession } from "../../lib/use-session";
import {
	BRAND_HREF,
	DOCS_HREF,
	MENU_PAGES,
	REPORT_HREF,
	SUPPORT_HREF,
} from "../../lib/site-links";

import { FundingLine } from "../funding-line";
import { HostServerButton } from "../host-server-button";
import { PartySheet, SheetHead } from "../portal/party-parts";
import { useSeasonTheme } from "../season-theme";
import { SnowToggle } from "../seasonal-effects";
import { XpromoFooterLink } from "../xpromo";
import { BuildLine } from "./build-line";
import { LowPerfSetting } from "./low-perf-setting";
import { sessionCheckFailed } from "./session-check";
import { SoundSettingsPanel } from "./sound-settings-panel";
import { menuTabs } from "./tabs";
import { useBoardTabs } from "./use-board-tabs";
import { menuKeyRows } from "./use-menu-keys";
import { useSeasonTab } from "./use-season-tab";

import "../../styles/system-menu.css";

export const LEGAL =
	"Renown is not affiliated with Valve Corporation. Team Fortress, the Team Fortress logo and all related art are trademarks of Valve Corporation.";

/** Whether the site fills the screen, and the way to switch. Null where the
 * browser cannot (an iPhone). */
function useFullscreen(): { on: boolean; toggle: () => void } | null {
	const [state, setState] = useState<{ can: boolean; on: boolean }>({
		can: false,
		on: false,
	});
	useEffect(() => {
		const read = () =>
			setState({
				can: document.fullscreenEnabled === true,
				on: document.fullscreenElement !== null,
			});
		read();
		document.addEventListener("fullscreenchange", read);
		return () => document.removeEventListener("fullscreenchange", read);
	}, []);
	if (!state.can) {
		return null;
	}
	return {
		on: state.on,
		toggle: () => {
			if (document.fullscreenElement) {
				void document.exitFullscreen();
			} else {
				void document.documentElement.requestFullscreen().catch(() => {
					// Refused (an embedded page): the menu stays as it is.
				});
			}
		},
	};
}

/** The words beside the snowflake, as sound and low performance have them. */
function SnowLine() {
	const { snowOff } = useSeasonTheme();
	return <span>{snowOff ? "Snow is off" : "Snow is on"}</span>;
}

/** A guest's way to the sign-in page, which has every way to sign in and the
 * form for a new account. It comes back to the page on show. */
export function MenuSignIn() {
	return (
		<a
			className="rn-btn"
			data-testid="menu-sign-in"
			href="/login"
			onClick={keepReturnPath}
		>
			Sign in
		</a>
	);
}

export function SystemMenu({
	onClose,
	onMatchmakingSettings = null,
	onSignOut,
	seasonTheme,
}: {
	onClose: () => void;
	/** Opens the Matchmaking settings dialog; null without Steam. */
	onMatchmakingSettings?: (() => void) | null;
	/** Null for a guest. */
	onSignOut: (() => void) | null;
	/** The season's theme id, for the snow switch. */
	seasonTheme?: unknown;
}) {
	const fullscreen = useFullscreen();
	const keyRows = menuKeyRows(menuTabs(useSeasonTab(), useBoardTabs()));
	// Staff only: the API decides again on every admin call.
	const session = useSession();
	const staff = staffRoleOf(
		(session.data?.user as { role?: unknown } | undefined)?.role
	);
	// A check without an answer is not a guest: the masthead offers Try again.
	const guest = !(
		onSignOut ||
		session.isPending ||
		session.data ||
		sessionCheckFailed(session)
	);
	return (
		<PartySheet className="sm" label="Menu" onClose={onClose}>
			<SheetHead label="Renown" onClose={onClose}>
				Menu
			</SheetHead>
			<div className="sm__rows">
				<button className="rn-btn rn-btn--go" onClick={onClose} type="button">
					Back to the game
				</button>
				{onMatchmakingSettings ? (
					<button
						className="rn-btn"
						onClick={() => {
							onClose();
							onMatchmakingSettings();
						}}
						type="button"
					>
						Matchmaking settings
					</button>
				) : null}
				{fullscreen ? (
					<button className="rn-btn" onClick={fullscreen.toggle} type="button">
						{fullscreen.on ? "Leave full screen" : "Full screen"}
					</button>
				) : null}
				<SoundSettingsPanel />
				{/* Draws nothing outside winter, so its row is only there with it. */}
				<div className="sm__switch">
					<SnowToggle theme={seasonTheme} />
					<SnowLine />
				</div>
				<LowPerfSetting />
				<a className="rn-btn" href={DOCS_HREF}>
					Field manual
				</a>
				<a className="rn-btn" href={BRAND_HREF}>
					Brand kit
				</a>
				{/* Draws nothing while Alchemy hosting is not open. */}
				<HostServerButton className="rn-btn" />
				<XpromoFooterLink />
				<a className="rn-btn" data-testid="menu-support" href={SUPPORT_HREF}>
					Chat with support
				</a>
				<a className="rn-btn" data-testid="menu-report" href={REPORT_HREF}>
					Report a problem
				</a>
				{onSignOut && staff ? (
					<a
						className="rn-btn rn-btn--blu"
						data-testid="menu-admin"
						href="/admin"
					>
						Admin
					</a>
				) : null}
				{guest ? <MenuSignIn /> : null}
				{onSignOut ? (
					<a className="rn-btn" data-testid="menu-account" href="/account">
						Account
					</a>
				) : null}
				{onSignOut ? (
					<button
						className="rn-btn rn-btn--red"
						onClick={() => {
							onClose();
							onSignOut();
						}}
						type="button"
					>
						Sign out
					</button>
				) : null}
			</div>
			{/* The pages no tab opens (lib/site-links.ts), as a footer would. */}
			<nav aria-label="Pages" className="sm__pages" data-testid="menu-pages">
				{MENU_PAGES.map((group) => (
					<section key={group.label}>
						<h3>{group.label}</h3>
						<ul>
							{group.links.map((link) => (
								<li key={link.href}>
									{link.href.startsWith("/") ? (
										<Link href={link.href as Route} onClick={onClose}>
											{link.label}
										</Link>
									) : (
										<a href={link.href}>{link.label}</a>
									)}
								</li>
							))}
						</ul>
					</section>
				))}
			</nav>
			<dl className="sm__keys">
				{keyRows.map((row) => (
					<div key={row.what}>
						<dt>
							{row.keys.map((key, index) => (
								<span key={key}>
									{index > 0 ? ` ${row.join ?? "or"} ` : ""}
									<kbd className="rn-key">{key}</kbd>
								</span>
							))}
						</dt>
						<dd>{row.what}</dd>
					</div>
				))}
			</dl>
			<FundingLine onOpen={onClose} />
			<p className="sm__legal">{LEGAL}</p>
			<BuildLine />
		</PartySheet>
	);
}
