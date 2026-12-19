"use client";

// The rows of the staff section (admin-staff.tsx): a server and when it last
// fetched the list, an admin, a ban and a log entry. Names and reasons were
// typed by somebody; each goes on the page as a text node, never as HTML.

import {
	STAFF_LOG_LABELS,
	STAFF_ROLE_PRESETS,
	type StaffAdmin,
	type StaffAnswer,
	type StaffBan,
	type StaffLogEntry,
	type StaffServer,
	type StaffViewer,
	staffMay,
	staffMayChange,
	staffServersWords,
} from "@renown/game-data";

import type { ChatResult } from "../chat/chat-api";
import { liftStaffBan, removeStaffAdmin } from "./staff-api";

/** Runs a staff action and says `done` when it worked. */
export type RunStaffAction = (
	action: () => Promise<ChatResult<StaffAnswer>>,
	done: string
) => void;

export function when(iso: string): string {
	const at = new Date(iso);
	return Number.isNaN(at.getTime())
		? ""
		: at.toLocaleString(undefined, {
				day: "numeric",
				hour: "2-digit",
				minute: "2-digit",
				month: "short",
			});
}

/** "just now", "4 min ago", "3 h ago" or "2 days ago". */
export function ago(iso: string, now: number): string {
	const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
	if (!Number.isFinite(minutes)) {
		return "";
	}
	if (minutes < 1) {
		return "just now";
	}
	if (minutes < 60) {
		return `${minutes} min ago`;
	}
	const hours = Math.floor(minutes / 60);
	if (hours < 48) {
		return `${hours} h ago`;
	}
	return `${Math.floor(hours / 24)} days ago`;
}

export function ServerRow({
	now,
	server,
}: {
	now: number;
	server: StaffServer;
}) {
	return (
		<li
			className="admin-chat__row admin-staff__server"
			data-stale={server.stale}
			data-testid="staff-server"
		>
			<p className="admin-chat__meta">
				<b>{server.label}</b>
				<span>{server.id}</span>
				<span>
					{server.lastSyncAt
						? `Synced ${ago(server.lastSyncAt, now)}`
						: "Never synced"}
				</span>
				{server.stale ? (
					<span className="rn-tag rn-tag--red">Out of date</span>
				) : null}
			</p>
		</li>
	);
}

export function AdminRow({
	admin,
	labelOf,
	onEdit,
	run,
	you,
}: {
	admin: StaffAdmin;
	labelOf: (id: string) => string;
	onEdit: (admin: StaffAdmin) => void;
	run: RunStaffAction;
	you: StaffViewer;
}) {
	const mine = admin.steamId === you.steamId;
	return (
		<li className="admin-chat__row" data-testid="staff-admin">
			<p className="admin-chat__meta">
				<b>
					{admin.name}
					{mine ? " (you)" : ""}
				</b>
				<span>{admin.steamId}</span>
				<span>{STAFF_ROLE_PRESETS[admin.role].label}</span>
				<span>Flags {admin.flags}</span>
				<span>Immunity {admin.immunity}</span>
			</p>
			<p className="admin-chat__note">
				{staffServersWords(admin.servers, labelOf)}
				{admin.source === "site"
					? ". A site admin: owner until put on the list."
					: admin.addedBy
						? `. Added by ${admin.addedBy}.`
						: "."}
			</p>
			{staffMayChange(you, admin) ? (
				<div className="ch-form__row">
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => onEdit(admin)}
						type="button"
					>
						{admin.source === "site" ? "Set role and flags" : "Edit"}
					</button>
					{admin.source === "list" ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--red"
							onClick={() =>
								run(
									() => removeStaffAdmin(admin.steamId),
									`${admin.name} is no longer an admin.`
								)
							}
							type="button"
						>
							Remove
						</button>
					) : null}
				</div>
			) : null}
		</li>
	);
}

/**
 * The signed-in owner when no Steam account is linked to them: they run the
 * page, but no game server knows them.
 */
export function YouRow({ you }: { you: StaffViewer }) {
	return (
		<li className="admin-chat__row" data-testid="staff-you">
			<p className="admin-chat__meta">
				<b>{you.name} (you)</b>
				<span>{STAFF_ROLE_PRESETS[you.role].label}</span>
				<span>Flags {you.flags}</span>
			</p>
			<p className="admin-chat__note">
				No Steam account is linked, so the game servers do not know you. Sign
				in with Steam on the account page to be an admin in game.
			</p>
		</li>
	);
}

function banLength(ban: StaffBan, now: number): string {
	if (ban.expiresAt === null) {
		return "Permanent";
	}
	const minutes = Math.max(
		1,
		Math.ceil((Date.parse(ban.expiresAt) - now) / 60_000)
	);
	if (minutes < 60) {
		return `${minutes} min left`;
	}
	const hours = Math.ceil(minutes / 60);
	return hours < 48 ? `${hours} h left` : `${Math.ceil(hours / 24)} days left`;
}

const BAN_SOURCES: Readonly<Record<StaffBan["source"], string>> = {
	game: "in game",
	site: "on the site account",
	web: "on this page",
};

export function BanRow({
	ban,
	labelOf,
	now,
	run,
	you,
}: {
	ban: StaffBan;
	labelOf: (id: string) => string;
	now: number;
	run: RunStaffAction;
	you: StaffViewer;
}) {
	return (
		<li className="admin-chat__row" data-testid="staff-ban">
			<p className="admin-chat__meta">
				<b>{ban.name}</b>
				<span>{ban.steamId}</span>
				<span>{banLength(ban, now)}</span>
				<span>{staffServersWords(ban.servers, labelOf)}</span>
			</p>
			<p className="admin-chat__note">
				Reason: {ban.reason}. By {ban.by} {BAN_SOURCES[ban.source]},{" "}
				{when(ban.at)}.
			</p>
			{staffMay(you, "unban") ? (
				<div className="ch-form__row">
					<button
						className="rn-btn rn-btn--sm"
						onClick={() =>
							run(() => liftStaffBan(ban.steamId), `${ban.name} is unbanned.`)
						}
						type="button"
					>
						Lift ban
					</button>
				</div>
			) : null}
		</li>
	);
}

export function StaffLogRow({ entry }: { entry: StaffLogEntry }) {
	return (
		<li className="admin-chat__log">
			<span>{when(entry.at)}</span>
			<b>{entry.by || "Admin"}</b>
			<span>
				{STAFF_LOG_LABELS[entry.action]} {entry.target.name}
				{entry.from === "game" ? " in game" : ""}
			</span>
			{entry.detail ? <span>{entry.detail}</span> : null}
		</li>
	);
}
