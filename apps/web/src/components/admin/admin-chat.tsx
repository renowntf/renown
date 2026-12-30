"use client";

// The Moderation pages over the chat: the reports that wait, and the mutes
// and bans in force with the form to add one by Steam ID. The rows are in
// admin-chat-rows.tsx, the log of what staff did in admin-log.tsx.

import { CHAT_MOD_LIST_MAX } from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { MuteRow, ReportRow } from "./admin-chat-rows";
import { MuteSheet, type MuteTarget } from "./admin-mute-sheet";
import { Empty, Rows } from "./admin-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import { ListLimit } from "./list-limit";
import { useChatMod } from "./use-chat-mod";

const STEAM_ID = /^[0-9]{17}$/;

function Said({ message }: Readonly<{ message: string }>) {
	return message ? (
		<p aria-live="polite" className="rn-staff__message" role="status">
			{message}
		</p>
	) : null;
}

/** /admin/moderation */
export function AdminReports() {
	const { busy, failed, message, reload, run, take, view } = useChatMod();
	const [muting, setMuting] = useState<MuteTarget | null>(null);
	if (!view) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	return (
		<section className="rn-panel admin-section" data-testid="admin-reports">
			{failed ? <LoadFailed onRetry={reload} /> : null}
			<Said message={message} />
			{view.reports.length === 0 ? (
				<Empty>No report waits.</Empty>
			) : (
				<Rows>
					{view.reports.map((report) => (
						<ReportRow
							busy={busy}
							key={report.id}
							onMute={setMuting}
							report={report}
							run={run}
						/>
					))}
				</Rows>
			)}
			<ListLimit max={CHAT_MOD_LIST_MAX} shown={view.reports.length} />
			{muting ? (
				<MuteSheet
					onClose={() => setMuting(null)}
					onDone={(next, done) => {
						take(next, done);
						setMuting(null);
					}}
					target={muting}
				/>
			) : null}
		</section>
	);
}

/** /admin/moderation/muted */
export function AdminMuted() {
	const { busy, failed, message, reload, run, take, view } = useChatMod();
	const [steamId, setSteamId] = useState("");
	const [problem, setProblem] = useState("");
	const [muting, setMuting] = useState<MuteTarget | null>(null);
	if (!view) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	const start = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const id = steamId.trim();
		if (!STEAM_ID.test(id)) {
			setProblem("A Steam ID is 17 digits, like 76561198000000000.");
			return;
		}
		setProblem("");
		const standing = view.mutes.find((mute) => mute.steamId === id);
		setMuting({ name: standing?.name ?? id, standing, steamId: id });
	};
	return (
		<section className="rn-panel admin-section" data-testid="admin-muted">
			<form className="rn-staff__find" onSubmit={start}>
				<label>
					Mute or ban by Steam ID
					<input
						autoComplete="off"
						className="rn-input"
						inputMode="numeric"
						maxLength={17}
						onChange={(event) => setSteamId(event.target.value)}
						placeholder="76561198000000000"
						type="text"
						value={steamId}
					/>
				</label>
				<button className="rn-btn" type="submit">
					Choose length
				</button>
			</form>
			{failed ? <LoadFailed onRetry={reload} /> : null}
			<Said message={problem || message} />
			{view.mutes.length === 0 ? (
				<Empty>Nobody is muted.</Empty>
			) : (
				<Rows>
					{view.mutes.map((mute) => (
						<MuteRow busy={busy} key={mute.steamId} mute={mute} run={run} />
					))}
				</Rows>
			)}
			<ListLimit max={CHAT_MOD_LIST_MAX} shown={view.mutes.length} />
			{muting ? (
				<MuteSheet
					onClose={() => setMuting(null)}
					onDone={(next, done) => {
						take(next, done);
						setMuting(null);
						setSteamId("");
					}}
					target={muting}
				/>
			) : null}
		</section>
	);
}
