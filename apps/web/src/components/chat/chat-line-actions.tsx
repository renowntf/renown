"use client";

// What a reader can do with one line: answer it, report it to the admins,
// and, for an admin, delete it or mute its writer. The API decides who may
// do what; a button that is not shown here is refused there as well. On a
// wide screen the buttons and their small forms open under the line; on a
// phone the buttons are a menu in the bottom drawer (the shared DropDrawer)
// and a form opens in a drawer of its own (the shared Credenza).

import {
	CHAT_REASON_MAX,
	CHAT_REPORT_REASON_LABELS,
	CHAT_REPORT_REASONS,
	type ChatLine,
	type ChatMe,
	type ChatReportReason,
} from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
} from "@renown/ui/components/drop-drawer";
import { type FormEvent, useEffect, useState } from "react";

import { copyText } from "../party-link-store";
import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { deleteChatLine, reportChatLine } from "./chat-api";
import { ChatForm, ChatFormNote, ChatMuteForm } from "./chat-mute-form";
import { chatActions } from "./use-chat";

type Mode = "menu" | "report" | "delete" | "mute" | "done";

const REPORT_REASONS: DropdownOption<ChatReportReason>[] =
	CHAT_REPORT_REASONS.map((entry) => ({
		label: CHAT_REPORT_REASON_LABELS[entry],
		value: entry,
	}));

function ReportForm({
	line,
	name,
	onCancel,
	onDone,
}: {
	line: ChatLine;
	/** The writer's name, for the drawer's heading. */
	name: string;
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
		<ChatForm
			actions={(form) => (
				<>
					<button
						className="ch-btn ch-btn--red"
						disabled={sending}
						form={form}
						type="submit"
					>
						Send report
					</button>
					<button className="ch-btn" onClick={onCancel} type="button">
						Cancel
					</button>
				</>
			)}
			message={message}
			onSubmit={submit}
			testId="chat-report-form"
			title={`Report the line by ${name}`}
		>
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
		</ChatForm>
	);
}

function DeleteForm({
	line,
	name,
	onCancel,
	onDeleted,
}: {
	line: ChatLine;
	/** The writer's name, for the drawer's heading. */
	name: string;
	onCancel: () => void;
	/** After the line went: the phone's drawer closes. Under the line on a
	 * wide screen the form goes with the line. */
	onDeleted?: () => void;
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
			onDeleted?.();
		} else {
			setMessage(answer.error);
		}
	}

	return (
		<ChatForm
			actions={(form) => (
				<>
					<button
						className="ch-btn ch-btn--red"
						disabled={saving}
						form={form}
						type="submit"
					>
						Delete for everyone
					</button>
					<button className="ch-btn" onClick={onCancel} type="button">
						Cancel
					</button>
				</>
			)}
			message={message}
			onSubmit={submit}
			testId="chat-delete-form"
			title={`Delete the line by ${name}`}
		>
			<label>
				<span>Reason for the log (optional)</span>
				<input
					maxLength={CHAT_REASON_MAX}
					onChange={(event) => setReason(event.target.value)}
					type="text"
					value={reason}
				/>
			</label>
		</ChatForm>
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
		return (
			<ReportForm
				line={line}
				name={author.name}
				onCancel={onClose}
				onDone={finish}
			/>
		);
	}
	if (mode === "delete") {
		return <DeleteForm line={line} name={author.name} onCancel={onClose} />;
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

/** A phone: the line's actions as a menu in the bottom drawer, and the form
 * an action asks for in a drawer of its own. The panel keeps this on the
 * page after the menu closes, so the drawer slides out instead of
 * vanishing; `open` says whether it is up. */
export function ChatLineDrawer({
	line,
	me,
	onClose,
	open,
}: {
	line: ChatLine;
	me: ChatMe;
	onClose: () => void;
	open: boolean;
}) {
	const [mode, setMode] = useState<Mode>("menu");
	const [done, setDone] = useState("");
	const [title, setTitle] = useState("");
	// A mute on its way keeps the drawer up, so a refusal is read.
	const [muting, setMuting] = useState(false);
	// It arrives already asked for: it opens a moment later so the drawer
	// slides in, and each time it opens again it starts at the menu.
	const [shown, setShown] = useState(false);
	useEffect(() => {
		setShown(open);
		if (open) {
			setMode("menu");
		}
	}, [open]);
	const { author } = line;
	if (!author) {
		return null;
	}
	const mine = author.steamId === me.steamId;
	const shut = (next: boolean) => {
		if (!next) {
			onClose();
		}
	};
	const finish = (heading: string, words: string) => {
		setTitle(heading);
		setDone(words);
		setMode("done");
	};
	return (
		<>
			<DropDrawer onOpenChange={shut} open={shown && mode === "menu"}>
				<DropDrawerContent
					drawerClassName="rn-drawer--menu"
					label={`Line by ${author.name}`}
				>
					{me.canPost ? (
						<DropDrawerItem onClick={() => chatActions.replyTo(line)}>
							Reply
						</DropDrawerItem>
					) : null}
					<DropDrawerItem onClick={() => copyText(line.text)}>
						Copy the text
					</DropDrawerItem>
					{me.canPost && !mine ? (
						<DropDrawerItem
							closeOnClick={false}
							onClick={() => setMode("report")}
						>
							Report
						</DropDrawerItem>
					) : null}
					{me.moderator ? (
						<DropDrawerItem
							className="is-danger"
							closeOnClick={false}
							data-testid="chat-delete"
							onClick={() => setMode("delete")}
						>
							Delete
						</DropDrawerItem>
					) : null}
					{me.moderator && !mine ? (
						<DropDrawerItem
							className="is-danger"
							closeOnClick={false}
							data-testid="chat-mute"
							onClick={() => setMode("mute")}
						>
							Mute
						</DropDrawerItem>
					) : null}
				</DropDrawerContent>
			</DropDrawer>
			<Credenza
				held={muting}
				onOpenChange={shut}
				open={shown && mode !== "menu"}
			>
				{mode === "report" ? (
					<ReportForm
						line={line}
						name={author.name}
						onCancel={onClose}
						onDone={(words) =>
							finish(`Report the line by ${author.name}`, words)
						}
					/>
				) : null}
				{mode === "delete" ? (
					<DeleteForm
						line={line}
						name={author.name}
						onCancel={onClose}
						onDeleted={onClose}
					/>
				) : null}
				{mode === "mute" ? (
					<ChatMuteForm
						name={author.name}
						onBusy={setMuting}
						onCancel={onClose}
						onDone={() =>
							finish(
								`Mute ${author.name}`,
								`${author.name} can no longer write in chat.`
							)
						}
						steamId={author.steamId}
					/>
				) : null}
				{mode === "done" ? (
					<CredenzaContent
						className="ch-sheet"
						footer={
							<div className="ch-sheet__foot">
								<div className="ch-form__row">
									<CredenzaClose className="ch-btn">Close</CredenzaClose>
								</div>
							</div>
						}
						header={
							<CredenzaTitle className="ch-sheet__title">{title}</CredenzaTitle>
						}
					>
						<ChatFormNote message={done} />
					</CredenzaContent>
				) : null}
			</Credenza>
		</>
	);
}
