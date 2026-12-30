"use client";

// The Matchmaking settings dialog, laid out like TF2's own panel: the party
// invite mode, ignoring invites, the team rule co-op always keeps,
// auto-queue after a run (post-match-queue.tsx), and the custom ping limit
// with every region's live ping (ping-limit-regions.tsx).
// Every change shows at once and is saved after a short pause
// (use-matchmaking-settings.ts). It opens from the lobby's ping line and
// from the Esc menu.

import {
	DEFAULT_PING_LIMIT,
	type MatchmakingSettings,
	PARTY_INVITE_MODE_LABELS,
	PARTY_INVITE_MODES,
	type PartyInviteMode,
} from "@renown/game-data";
import { type ReactNode, useState } from "react";

import { SkelLines } from "../skeleton-bars";
import {
	closeMatchmakingSettings,
	type SettingsLoad,
	updateSettings,
} from "../use-matchmaking-settings";
import { PartySheet, SheetHead } from "./party-parts";
import { PingLimitRegions } from "./ping-limit-regions";
import { TfDropdown } from "./tf-dropdown";

import "../../styles/matchmaking-settings.css";

const MODE_OPTIONS = PARTY_INVITE_MODES.map((mode) => ({
	label: PARTY_INVITE_MODE_LABELS[mode],
	value: mode,
}));

function Check({
	checked,
	children,
	disabled = false,
	hint,
	onChange,
}: {
	checked: boolean;
	children: ReactNode;
	disabled?: boolean;
	hint?: string;
	onChange?: (checked: boolean) => void;
}) {
	return (
		<label className={`mm-check ${disabled ? "is-locked" : ""}`} title={hint}>
			<input
				checked={checked}
				disabled={disabled}
				onChange={(event) => onChange?.(event.currentTarget.checked)}
				type="checkbox"
			/>
			<span>{children}</span>
		</label>
	);
}

function SettingsForm({
	outdated,
	settings,
}: {
	/** The latest settings did not load: these are from an earlier read. */
	outdated: boolean;
	settings: MatchmakingSettings;
}) {
	// The last custom limit, so turning it off and on again keeps it.
	const [lastLimit, setLastLimit] = useState(
		settings.pingLimit ?? DEFAULT_PING_LIMIT
	);
	const custom = settings.pingLimit !== null;
	const toggleLimit = (on: boolean) => {
		if (settings.pingLimit !== null) {
			setLastLimit(settings.pingLimit);
		}
		updateSettings({ pingLimit: on ? lastLimit : null });
	};
	return (
		<div className="mm-form">
			{outdated ? (
				<p aria-live="polite" className="mm-note" role="status">
					Your latest settings did not load, so these may be out of date. Close
					this and try again.
				</p>
			) : null}
			<TfDropdown<PartyInviteMode>
				label="Party invite mode"
				onChange={(inviteMode) => updateSettings({ inviteMode })}
				options={MODE_OPTIONS}
				value={settings.inviteMode}
			/>
			<Check
				checked={settings.ignoreInvites}
				onChange={(ignoreInvites) => updateSettings({ ignoreInvites })}
			>
				Ignore invites to parties
			</Check>
			<Check
				checked
				disabled
				hint="Always on: Mann vs. Machine puts the whole party on one team"
			>
				Keep party members on the same team
			</Check>
			<Check
				checked={settings.autoQueue}
				hint="After a run, queue for the same playlist again after a 10 second countdown you can cancel. In a party only the leader's setting counts."
				onChange={(autoQueue) => updateSettings({ autoQueue })}
			>
				Auto-queue after a run
			</Check>
			<Check checked={custom} onChange={toggleLimit}>
				Use custom ping limit
			</Check>
			<p className="mm-note">
				A region over this limit is grey below, and the queue does not seat you
				there.
			</p>
			<PingLimitRegions
				limit={settings.pingLimit}
				onLimit={
					custom ? (pingLimit) => updateSettings({ pingLimit }) : undefined
				}
			/>
		</div>
	);
}

function Waiting({ load }: { load: SettingsLoad }) {
	if (load !== "error") {
		return (
			<SkelLines
				height={38}
				label="Loading your matchmaking settings"
				widths={SETTINGS_WAIT}
			/>
		);
	}
	return (
		<p aria-live="polite" className="mm-note" role="status">
			Your matchmaking settings did not load. Close this and try again.
		</p>
	);
}

/** The settings on their way: the shape of their rows (skeleton-bars.tsx). */
const SETTINGS_WAIT = ["100%", "100%", "70%"] as const;

/** The dialog, open. matchmaking-settings-host.tsx loads and mounts it. */
export function MatchmakingSettingsDialog({
	load,
	settings,
}: {
	load: SettingsLoad;
	/** Null while the first read is on its way, or when it failed. */
	settings: MatchmakingSettings | null;
}) {
	return (
		<PartySheet
			className="mm"
			label="Matchmaking settings"
			onClose={closeMatchmakingSettings}
		>
			<SheetHead label="Renown" onClose={closeMatchmakingSettings}>
				Matchmaking settings
			</SheetHead>
			{settings ? (
				<SettingsForm outdated={load === "error"} settings={settings} />
			) : (
				<Waiting load={load} />
			)}
		</PartySheet>
	);
}
