"use client";

// The rows of the chat moderation section (admin-chat.tsx): a report, a
// mute in force and a log entry. Every line, name, note and reason in them
// was typed by somebody. Each is put on the page as a text node; none is
// ever used as HTML.

import {
	CHAT_MOD_ACTION_LABELS,
	CHAT_REPORT_REASON_LABELS,
	type ChatModLogEntry,
	type ChatReport,
	type ChatStanding,
	chatMuteWords,
} from "@renown/game-data";

import {
	type ChatResult,
	closeChatReport,
	deleteChatLine,
	liftChatMute,
} from "../chat/chat-api";

/** Runs an admin action and says `done` when it worked. */
export type RunChatAction = (
	action: () => Promise<ChatResult<unknown>>,
	done: string
) => void;

function when(iso: string): string {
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

export function ReportRow({
	onMute,
	report,
	run,
}: {
	onMute: (target: { name: string; steamId: string }) => void;
	report: ChatReport;
	run: RunChatAction;
}) {
	const { line } = report;
	return (
		<li className="admin-chat__row" data-testid="chat-report">
			<p className="admin-chat__text">{line.text}</p>
			<p className="admin-chat__meta">
				<b>{line.name ?? "System"}</b>
				{line.steamId ? <span>{line.steamId}</span> : null}
				<span>{when(line.at)}</span>
				<span>
					{report.reporters} {report.reporters === 1 ? "report" : "reports"}:{" "}
					{report.reasons
						.map((reason) => CHAT_REPORT_REASON_LABELS[reason])
						.join(", ")}
				</span>
				{report.lineStanding ? null : (
					<span className="rn-tag">Line already gone</span>
				)}
			</p>
			{report.note ? (
				<p className="admin-chat__note">Note: {report.note}</p>
			) : null}
			<div className="ch-form__row">
				{report.lineStanding ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--red"
						onClick={() =>
							run(
								() => deleteChatLine(line.id, "Reported"),
								"Line deleted and the report closed."
							)
						}
						type="button"
					>
						Delete line
					</button>
				) : null}
				{line.steamId && line.name ? (
					<button
						className="rn-btn rn-btn--sm rn-btn--red"
						onClick={() =>
							onMute({ name: line.name ?? "", steamId: line.steamId ?? "" })
						}
						type="button"
					>
						Mute writer
					</button>
				) : null}
				<button
					className="rn-btn rn-btn--sm"
					onClick={() =>
						run(() => closeChatReport(report.id), "Report closed.")
					}
					type="button"
				>
					Close report
				</button>
			</div>
		</li>
	);
}

export function MuteRow({
	mute,
	now,
	run,
}: {
	mute: ChatStanding;
	now: number;
	run: RunChatAction;
}) {
	return (
		<li className="admin-chat__row" data-testid="chat-mute-row">
			<p className="admin-chat__meta">
				<b>{mute.name}</b>
				<span>{mute.steamId}</span>
				<span>{chatMuteWords(mute, now)}</span>
				<span>
					by {mute.by}, {when(mute.at)}
				</span>
			</p>
			<p className="admin-chat__note">Reason: {mute.reason}</p>
			<div className="ch-form__row">
				<button
					className="rn-btn rn-btn--sm"
					data-testid="chat-lift"
					onClick={() =>
						run(
							() => liftChatMute(mute.steamId),
							`${mute.name} can write in chat again.`
						)
					}
					type="button"
				>
					Lift
				</button>
			</div>
		</li>
	);
}

export function LogRow({ entry }: { entry: ChatModLogEntry }) {
	return (
		<li className="admin-chat__log">
			<span>{when(entry.at)}</span>
			<b>{entry.by.name || "Admin"}</b>
			<span>
				{CHAT_MOD_ACTION_LABELS[entry.action]}
				{entry.target ? ` ${entry.target.name}` : ""}
				{entry.minutes === null ? "" : ` for ${entry.minutes} min`}
			</span>
			{entry.reason ? <span>Reason: {entry.reason}</span> : null}
			{entry.line ? (
				<span className="admin-chat__text">{entry.line.text}</span>
			) : null}
		</li>
	);
}
