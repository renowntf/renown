"use client";

// Server staff on the admin page (GET /api/renown/admin/staff, game-data
// staff.ts): who is an admin on the game servers, who is banned from them,
// when each server last fetched the list, and what staff did. Every game
// server reads this list with the staff_sync plugin, so nobody edits
// admins_simple.ini by hand. A failed read says so, with a way to try again
// (a mod never gets here: the page and the API are admin only). On a phone
// the add, edit and ban forms open as a bottom drawer.

import {
	type StaffAdmin,
	type StaffAnswer,
	staffMay,
} from "@renown/game-data";
import { type ReactNode, useCallback, useEffect, useId, useState } from "react";

import type { ChatResult } from "../chat/chat-api";
import { StaffAdminForm, StaffBanForm } from "./admin-staff-forms";
import {
	AdminRow,
	BanRow,
	ServerRow,
	StaffLogRow,
	YouRow,
} from "./admin-staff-rows";
import { readStaff } from "./staff-api";

import "../../styles/chat.css";
import "../../styles/chat-admin.css";
import "../../styles/staff-admin.css";

/** Log entries shown; the API sends up to 50. */
const LOG_SHOWN = 30;

type Sheet =
	| { kind: "admin"; admin: StaffAdmin | null }
	| { kind: "ban" }
	| null;

/**
 * A form over the list: a panel under its heading on a wide screen, a
 * drawer from the bottom on a phone (staff-admin.css). Escape or a tap
 * outside closes it.
 */
function StaffSheet({
	children,
	onClose,
	title,
}: {
	children: ReactNode;
	onClose: () => void;
	title: string;
}) {
	const titleId = useId();
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onClose();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return (
		<>
			<button
				aria-label="Close"
				className="admin-staff__scrim"
				onClick={onClose}
				tabIndex={-1}
				type="button"
			/>
			<div
				aria-labelledby={titleId}
				className="admin-chat__sheet admin-staff__sheet"
				role="dialog"
			>
				<h4 className="admin-staff__sheet-title" id={titleId}>
					{title}
				</h4>
				{children}
			</div>
		</>
	);
}

export function AdminStaff() {
	const [view, setView] = useState<StaffAnswer | null>(null);
	const [message, setMessage] = useState("");
	const [now, setNow] = useState(() => Date.now());
	const [sheet, setSheet] = useState<Sheet>(null);
	const [failed, setFailed] = useState<string | null>(null);

	const show = useCallback((next: StaffAnswer) => {
		setView(next);
		setNow(Date.now());
	}, []);

	const load = useCallback(
		async (signal?: AbortSignal) => {
			const answer = await readStaff(signal);
			if (answer.ok) {
				setFailed(null);
				show(answer.data);
			} else if (!signal?.aborted) {
				setFailed(answer.error);
			}
			return answer;
		},
		[show]
	);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		// The sync times move on their own; read them again every minute.
		const timer = window.setInterval(() => void load(), 60_000);
		return () => {
			controller.abort();
			window.clearInterval(timer);
		};
	}, [load]);

	async function run(
		action: () => Promise<ChatResult<StaffAnswer>>,
		done: string
	) {
		const answer = await action();
		if (!answer.ok) {
			setMessage(answer.error);
			return;
		}
		setMessage(done);
		show(answer.data);
	}

	if (!view) {
		return failed ? (
			<section className="rn-panel admin-section rn-staff__failed">
				<p role="alert">The staff lists did not load: {failed}.</p>
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => void load()}
					type="button"
				>
					Try again
				</button>
			</section>
		) : null;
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
	const close = () => setSheet(null);

	return (
		<section
			className="rn-panel admin-section admin-chat admin-staff"
			data-testid="admin-staff"
		>
			<div className="admin-section__heading">
				<div>
					<h2>Game servers</h2>
				</div>
				<button className="ch-btn" onClick={() => void load()} type="button">
					Refresh
				</button>
			</div>
			<p className="admin-section__note">
				Every game server reads these admins and bans within a minute. Bans
				typed in game show up here too.
			</p>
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
						className="ch-btn ch-btn--go"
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
					onClose={close}
					title={sheet.admin ? `Change ${sheet.admin.name}` : "Add an admin"}
				>
					<StaffAdminForm
						admin={sheet.admin}
						key={sheet.admin?.steamId ?? "new"}
						onCancel={close}
						onDone={(next, name) => {
							show(next);
							setMessage(
								sheet.admin ? `${name} is saved.` : `${name} is now an admin.`
							);
							setSheet(null);
						}}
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
						servers={view.servers}
						you={you}
					/>
				</div>
			)}

			<div className="admin-staff__bar">
				<h3>Bans ({view.bans.length})</h3>
				{staffMay(you, "ban") ? (
					<button
						className="ch-btn ch-btn--red"
						onClick={() => {
							setMessage("");
							setSheet({ kind: "ban" });
						}}
						type="button"
					>
						Ban a Steam ID
					</button>
				) : null}
			</div>
			{sheet?.kind === "ban" ? (
				<StaffSheet onClose={close} title="Ban a Steam ID">
					<StaffBanForm
						onCancel={close}
						onDone={(next, steamId) => {
							show(next);
							const banned = next.bans.find((ban) => ban.steamId === steamId);
							setMessage(`${banned?.name ?? steamId} is banned.`);
							setSheet(null);
						}}
						servers={view.servers}
					/>
				</StaffSheet>
			) : null}
			{view.bans.length === 0 ? (
				<p className="admin-chat__empty">Nobody is banned.</p>
			) : (
				<ul className="admin-chat__list">
					{view.bans.map((ban) => (
						<BanRow
							ban={ban}
							key={ban.steamId}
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
					{view.log.slice(0, LOG_SHOWN).map((entry) => (
						<StaffLogRow entry={entry} key={entry.id} />
					))}
				</ul>
			)}
		</section>
	);
}
