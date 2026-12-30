"use client";

// Server staff on the admin page (GET /api/renown/admin/staff, game-data
// staff.ts): who is an admin on the game servers, who is banned from them,
// when each server last fetched the list, and what staff did. Every game
// server reads this list with the staff_sync plugin, so nobody edits
// admins_simple.ini by hand. A failed read says so, with a way to try again
// (a mod never gets here: the page and the API are admin only). On a phone
// the add, edit and ban forms open as a bottom drawer.

import {
	STAFF_LOG_MAX,
	type StaffAdmin,
	type StaffAnswer,
	staffMay,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import type { ChatResult } from "../chat/chat-api";
import { StaffBanForm } from "./admin-staff-ban-form";
import { BanRow, IpBanRow } from "./admin-staff-ban-rows";
import { StaffAdminForm } from "./admin-staff-forms";
import { AdminRow, ServerRow, StaffLogRow, YouRow } from "./admin-staff-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import { ListLimit } from "./list-limit";
import { onePress } from "./one-press";
import { readStaff } from "./staff-api";
import { StaffSheet } from "./staff-sheet";

import "../../styles/chat-panel.css";
import "../../styles/chat-admin.css";
import "../../styles/staff-admin.css";

type Sheet =
	| { kind: "admin"; admin: StaffAdmin | null; note?: string }
	| { kind: "ban" }
	| null;

export function AdminStaff() {
	const [view, setView] = useState<StaffAnswer | null>(null);
	const [message, setMessage] = useState("");
	const [now, setNow] = useState(() => Date.now());
	const [sheet, setSheet] = useState<Sheet>(null);
	const [failed, setFailed] = useState(false);
	const [busy, setBusy] = useState(false);
	/** A form of this page was sent and has no answer yet. */
	const [saving, setSaving] = useState(false);
	const [press] = useState(() => onePress(setBusy));

	const show = useCallback((next: StaffAnswer) => {
		setView(next);
		setFailed(false);
		setNow(Date.now());
	}, []);

	const load = useCallback(
		async (signal?: AbortSignal) => {
			const answer = await readStaff(signal);
			if (answer.ok) {
				show(answer.data);
			} else if (!signal?.aborted) {
				setFailed(true);
			}
			return answer;
		},
		[show]
	);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		// The sync times move on their own; read them again every minute.
		const timer = window.setInterval(() => {
			setNow(Date.now());
			void load();
		}, 60_000);
		return () => {
			controller.abort();
			window.clearInterval(timer);
		};
	}, [load]);

	const run = (action: () => Promise<ChatResult<StaffAnswer>>, done: string) =>
		press(action, {
			done,
			read: (data) => (data ? show(data) : load()),
			say: setMessage,
		});

	if (!view) {
		return failed ? <LoadFailed onRetry={() => void load()} /> : <LoadWait />;
	}

	const { you } = view;
	const labelOf = (id: string) =>
		view.servers.find((server) => server.id === id)?.label ?? id;
	const stale = view.servers.filter((server) => server.stale);
	// Nobody on the list yet: the site admins stand in as owners, and the
	// add form is open under them.
	const listed = view.admins.some((admin) => admin.source === "list");
	const unlinked =
		you.steamId === null ||
		!view.admins.some((admin) => admin.steamId === you.steamId);
	// An IP banned with an account is in the account's row.
	const banned = new Set(view.bans.map((ban) => ban.steamId));
	const ipAlone = view.ipBans.filter(
		(ban) => !(ban.steamId && banned.has(ban.steamId))
	);
	const banCount = view.bans.length + ipAlone.length;
	const close = () => setSheet(null);
	const openListed = (
		next: StaffAnswer,
		admin: StaffAdmin,
		note = `${admin.name} is on the list already. This is their entry.`
	) => {
		show(next);
		setSheet({ admin, kind: "admin", note });
	};

	return (
		<section
			className="rn-panel admin-section admin-chat admin-staff"
			data-testid="admin-staff"
		>
			<div className="admin-section__heading">
				<div>
					<h2>Game servers</h2>
				</div>
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => void load()}
					type="button"
				>
					Refresh
				</button>
			</div>
			<p className="admin-section__note">
				Every game server reads these admins and bans within a minute. Bans
				typed in game and bans by StAC, the anti-cheat, show up here too.
			</p>
			{failed ? <LoadFailed onRetry={() => void load()} /> : null}
			{stale.length > 0 ? (
				<p className="admin-staff__alert" role="alert">
					{stale.map((server) => server.label).join(", ")}{" "}
					{stale.length === 1 ? "has" : "have"} not synced for over 10 minutes,
					so {stale.length === 1 ? "its" : "their"} admins and bans may be out
					of date.
				</p>
			) : null}
			{message ? (
				<p aria-live="polite" className="admin-chat__message" role="status">
					{message}
				</p>
			) : null}

			<h3>Servers</h3>
			<ul className="admin-chat__list">
				{view.servers.map((server) => (
					<ServerRow key={server.id} now={now} server={server} />
				))}
			</ul>

			<div className="admin-staff__bar">
				<h3>Admins ({view.admins.length})</h3>
				{listed && staffMay(you, "manage") ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						onClick={() => {
							setMessage("");
							setSheet({ admin: null, kind: "admin" });
						}}
						type="button"
					>
						Add admin
					</button>
				) : null}
			</div>
			{sheet?.kind === "admin" ? (
				<StaffSheet
					busy={saving}
					onClose={close}
					title={sheet.admin ? `Change ${sheet.admin.name}` : "Add an admin"}
				>
					<StaffAdminForm
						admin={sheet.admin}
						key={`${sheet.admin?.steamId} ${sheet.admin?.updatedAt}`}
						note={sheet.note}
						onCancel={close}
						onDone={(next, name) => {
							show(next);
							setMessage(
								sheet.admin ? `${name} is saved.` : `${name} is now an admin.`
							);
							setSheet(null);
						}}
						onListed={openListed}
						onSaving={setSaving}
						saving={saving}
						servers={view.servers}
						you={you}
					/>
				</StaffSheet>
			) : null}
			<ul className="admin-chat__list">
				{unlinked ? <YouRow you={you} /> : null}
				{view.admins.map((admin) => (
					<AdminRow
						admin={admin}
						busy={busy}
						key={admin.steamId}
						labelOf={labelOf}
						onEdit={(chosen) => {
							setMessage("");
							setSheet({ admin: chosen, kind: "admin" });
						}}
						run={run}
						you={you}
					/>
				))}
			</ul>
			{listed || !staffMay(you, "manage") ? null : (
				<div className="admin-chat__sheet admin-staff__first">
					<h4 className="admin-staff__sheet-title">Add the first admin</h4>
					<StaffAdminForm
						admin={null}
						onCancel={null}
						onDone={(next, name) => {
							show(next);
							setMessage(`${name} is now an admin.`);
						}}
						onListed={openListed}
						onSaving={setSaving}
						saving={saving}
						servers={view.servers}
						you={you}
					/>
				</div>
			)}

			<div className="admin-staff__bar">
				<h3>Bans ({banCount})</h3>
				{staffMay(you, "ban") ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--red"
						onClick={() => {
							setMessage("");
							setSheet({ kind: "ban" });
						}}
						type="button"
					>
						Ban a player or IP
					</button>
				) : null}
			</div>
			{sheet?.kind === "ban" ? (
				<StaffSheet busy={saving} onClose={close} title="Ban a player or IP">
					<StaffBanForm
						onCancel={close}
						onDone={(next, target) => {
							show(next);
							const name = next.bans.find(
								(ban) => ban.steamId === target
							)?.name;
							setMessage(`${name ?? target} is banned.`);
							setSheet(null);
						}}
						onSaving={setSaving}
						saving={saving}
						servers={view.servers}
					/>
				</StaffSheet>
			) : null}
			{banCount === 0 ? (
				<p className="admin-chat__empty">Nobody is banned.</p>
			) : (
				<ul className="admin-chat__list">
					{view.bans.map((ban) => (
						<BanRow
							ban={ban}
							busy={busy}
							ips={view.ipBans
								.filter((entry) => entry.steamId === ban.steamId)
								.map((entry) => entry.ip)}
							key={ban.steamId}
							labelOf={labelOf}
							now={now}
							run={run}
							you={you}
						/>
					))}
					{ipAlone.map((ban) => (
						<IpBanRow
							ban={ban}
							busy={busy}
							key={ban.id}
							labelOf={labelOf}
							now={now}
							run={run}
							you={you}
						/>
					))}
				</ul>
			)}

			<h3>What staff did</h3>
			{view.log.length === 0 ? (
				<p className="admin-chat__empty">Nothing yet.</p>
			) : (
				<ul className="admin-chat__list">
					{view.log.map((entry) => (
						<StaffLogRow entry={entry} key={entry.id} />
					))}
				</ul>
			)}
			<ListLimit max={STAFF_LOG_MAX} shown={view.log.length} />
		</section>
	);
}
