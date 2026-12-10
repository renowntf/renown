"use client";

// What a reader can do with one line: answer it, report it to the admins,
// and, for an admin, delete it or mute its writer. The API decides who may
// do what; a button that is not shown here is refused there as well.

import {
	CHAT_REASON_MAX,
	CHAT_REPORT_REASON_LABELS,
	CHAT_REPORT_REASONS,
	type ChatLine,
	type ChatMe,
	type ChatReportReason,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { deleteChatLine, reportChatLine } from "./chat-api";
import { ChatFormNote, ChatMuteForm } from "./chat-mute-form";
import { chatActions } from "./use-chat";

type Mode = "menu" | "report" | "delete" | "mute" | "done";

const REPORT_REASONS: DropdownOption<ChatReportReason>[] =
	CHAT_REPORT_REASONS.map((entry) => ({
		label: CHAT_REPORT_REASON_LABELS[entry],
		value: entry,
	}));

function ReportForm({
	line,
	onCancel,
	onDone,
}: {
	line: ChatLine;
	onCancel: () => void;
	onDone: (words: string) => void;
}) {
	const [reason, setReason] = useState<ChatReportReason>("spam");
	const [note, setNote] = useState("");
	const [message, setMessage] = useState("");
	const [sending, setSending] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSending(true);
		const answer = await reportChatLine({ lineId: line.id, note, reason });
		setSending(false);
		if (answer.ok) {
			onDone("Reported. An admin will look at it.");
		} else {
			setMessage(answer.error);
		}
	}

	return (
		<form className="ch-form" data-testid="chat-report-form" onSubmit={submit}>
			<TfDropdown
				label="What is wrong with it"
				onChange={setReason}
				options={REPORT_REASONS}
				size="sm"
				value={reason}
			/>
			<label>
				<span>A few words for the admins (optional)</span>
				<input
					maxLength={CHAT_REASON_MAX}
					onChange={(event) => setNote(event.target.value)}
					type="text"
					value={note}
				/>
			</label>
			<div className="ch-form__row">
				<button className="ch-btn ch-btn--red" disabled={sending} type="submit">
					Send report
				</button>
				<button className="ch-btn" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}

function DeleteForm({
	line,
	onCancel,
}: {
	line: ChatLine;
	onCancel: () => void;
}) {
	const [reason, setReason] = useState("");
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		const answer = await deleteChatLine(line.id, reason);
		setSaving(false);
		// A line that is already gone is gone here too.
		if (answer.ok || answer.status === 404) {
			chatActions.removed(line.id);
		} else {
			setMessage(answer.error);
		}
	}

	return (
		<form className="ch-form" data-testid="chat-delete-form" onSubmit={submit}>
			<label>
				<span>Reason for the log (optional)</span>
				<input
					maxLength={CHAT_REASON_MAX}
					onChange={(event) => setReason(event.target.value)}
					type="text"
					value={reason}
				/>
			</label>
			<div className="ch-form__row">
				<button className="ch-btn ch-btn--red" disabled={saving} type="submit">
					Delete for everyone
				</button>
				<button className="ch-btn" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}

/** True when the reader can do anything with the line. */
export function hasLineActions(line: ChatLine, me: ChatMe | null): boolean {
	return line.author !== null && me !== null && (me.canPost || me.moderator);
}

export function ChatLineActions({
	line,
	me,
	onClose,
}: {
	line: ChatLine;
	me: ChatMe;
	onClose: () => void;
}) {
	const [mode, setMode] = useState<Mode>("menu");
	const [done, setDone] = useState("");
	const { author } = line;
	if (!author) {
		return null;
	}
	const mine = author.steamId === me.steamId;
	const finish = (words: string) => {
		setDone(words);
		setMode("done");
	};
	if (mode === "report") {
		return <ReportForm line={line} onCancel={onClose} onDone={finish} />;
	}
	if (mode === "delete") {
		return <DeleteForm line={line} onCancel={onClose} />;
	}
	if (mode === "mute") {
		return (
			<ChatMuteForm
				name={author.name}
				onCancel={onClose}
				onDone={() => finish(`${author.name} can no longer write in chat.`)}
				steamId={author.steamId}
			/>
		);
	}
	if (mode === "done") {
		return <ChatFormNote message={done} />;
	}
	return (
		<div className="ch-actions" data-testid="chat-line-actions">
			{me.canPost ? (
				<button
					className="ch-btn"
					onClick={() => {
						chatActions.replyTo(line);
						onClose();
					}}
					type="button"
				>
					Reply
				</button>
			) : null}
			{me.canPost && !mine ? (
				<button
					className="ch-btn"
					onClick={() => setMode("report")}
					type="button"
				>
					Report
				</button>
			) : null}
			{me.moderator ? (
				<button
					className="ch-btn ch-btn--red"
					data-testid="chat-delete"
					onClick={() => setMode("delete")}
					type="button"
				>
					Delete
				</button>
			) : null}
			{me.moderator && !mine ? (
				<button
					className="ch-btn ch-btn--red"
					data-testid="chat-mute"
					onClick={() => setMode("mute")}
					type="button"
				>
					Mute
				</button>
			) : null}
		</div>
	);
}
