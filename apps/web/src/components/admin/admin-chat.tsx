"use client";

// Chat moderation on the admin page (GET /api/renown/chat/mod, game-data
// chat-moderation.ts): the reports that wait, the mutes and bans in force,
// a form to mute a merc by Steam ID, and the log of what admins did
// (rows in admin-chat-rows.tsx). The section stays away when the answer is
// missing: an account without the admin role gets 403 from the API.

import type { ChatModAnswer } from "@renown/game-data";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { type ChatResult, readChatMod } from "../chat/chat-api";
import { ChatMuteForm } from "../chat/chat-mute-form";
import { LogRow, MuteRow, ReportRow } from "./admin-chat-rows";

import "../../styles/chat.css";
import "../../styles/chat-admin.css";

/** Log entries shown; the API sends up to 100. */
const LOG_SHOWN = 30;
const STEAM_ID = /^[0-9]{17}$/;

export function AdminChat() {
	const [view, setView] = useState<ChatModAnswer | null>(null);
	const [message, setMessage] = useState("");
	const [now, setNow] = useState(() => Date.now());
	const [muting, setMuting] = useState<{
		name: string;
		steamId: string;
	} | null>(null);
	const [steamId, setSteamId] = useState("");

	const load = useCallback(async (signal?: AbortSignal) => {
		const answer = await readChatMod(signal);
		if (answer.ok) {
			setView(answer.data);
			setNow(Date.now());
		}
		return answer;
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	/** Runs an admin action, then shows the view as it is after it. */
	async function run(action: () => Promise<ChatResult<unknown>>, done: string) {
		const answer = await action();
		if (!answer.ok) {
			setMessage(answer.error);
			return;
		}
		setMessage(done);
		await load();
	}

	function startMute(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const id = steamId.trim();
		if (!STEAM_ID.test(id)) {
			setMessage("A Steam ID is 17 digits, like 76561198000000000.");
			return;
		}
		setMessage("");
		setMuting({ name: id, steamId: id });
	}

	if (!view) {
		return null;
	}

	return (
		<section
			className="rn-panel admin-section admin-chat"
			data-testid="admin-chat"
		>
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Global chat</p>
					<h2>Chat moderation</h2>
				</div>
				<button className="ch-btn" onClick={() => void load()} type="button">
					Refresh
				</button>
			</div>
			{message ? (
				<p aria-live="polite" className="admin-chat__message" role="status">
					{message}
				</p>
			) : null}

			{muting ? (
				<div className="admin-chat__sheet">
					<p className="admin-chat__meta">
						<b>{muting.name}</b>
						<span>{muting.steamId}</span>
					</p>
					<ChatMuteForm
						name={muting.name}
						onCancel={() => setMuting(null)}
						onDone={(next) => {
							setView(next);
							setNow(Date.now());
							// The name the API found for a Steam ID typed in by hand.
							const muted = next.mutes.find(
								(row) => row.steamId === muting.steamId
							);
							setMessage(
								`${muted?.name ?? muting.name} can no longer write in chat.`
							);
							setMuting(null);
							setSteamId("");
						}}
						steamId={muting.steamId}
					/>
				</div>
			) : null}

			<h3>Reports that wait ({view.reports.length})</h3>
			{view.reports.length === 0 ? (
				<p className="admin-chat__empty">No report waits.</p>
			) : (
				<ul className="admin-chat__list">
					{view.reports.map((report) => (
						<ReportRow
							key={report.id}
							onMute={setMuting}
							report={report}
							run={run}
						/>
					))}
				</ul>
			)}

			<h3>Muted and banned ({view.mutes.length})</h3>
			{view.mutes.length === 0 ? (
				<p className="admin-chat__empty">Nobody is muted.</p>
			) : (
				<ul className="admin-chat__list">
					{view.mutes.map((mute) => (
						<MuteRow key={mute.steamId} mute={mute} now={now} run={run} />
					))}
				</ul>
			)}

			<form className="admin-chat__find" onSubmit={startMute}>
				<label>
					Mute or ban by Steam ID
					<input
						inputMode="numeric"
						maxLength={17}
						onChange={(event) => setSteamId(event.target.value)}
						placeholder="76561198000000000"
						type="text"
						value={steamId}
					/>
				</label>
				<button className="ch-btn" type="submit">
					Choose length
				</button>
			</form>

			<h3>What admins did</h3>
			{view.log.length === 0 ? (
				<p className="admin-chat__empty">Nothing yet.</p>
			) : (
				<ul className="admin-chat__list">
					{view.log.slice(0, LOG_SHOWN).map((entry) => (
						<LogRow entry={entry} key={entry.id} />
					))}
				</ul>
			)}
		</section>
	);
}
