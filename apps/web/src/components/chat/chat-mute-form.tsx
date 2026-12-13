"use client";

// The mute sheet (game-data chat-moderation.ts): how long, and why. Used on
// a line in the chat and in the admin view. The API checks the admin role
// and the values again; this form only saves a round trip. ChatForm is the
// frame every small form of the chat shares.

import {
	CHAT_MUTE_PRESETS,
	CHAT_REASON_MAX,
	type ChatModAnswer,
	chatMuteProblem,
} from "@renown/game-data";
import {
	CredenzaContent,
	CredenzaTitle,
	useCredenzaMode,
} from "@renown/ui/components/credenza";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { muteChatMerc } from "./chat-api";

/** What a small form of the chat says back, when it says anything. */
export function ChatFormNote({ message }: { message: string }) {
	return message ? (
		<p aria-live="polite" className="ch-form__note" role="status">
			{message}
		</p>
	) : null;
}

/** A small form of the chat: its fields, its buttons and what it says back.
 * Under a line on a wide screen and in the admin view it is one block. In a
 * line's drawer on a phone (chat-line-actions.tsx) the title stays on top
 * and the buttons at the foot while the fields scroll between them, so the
 * buttons point at the form by its id. */
export function ChatForm({
	actions,
	children,
	message,
	onSubmit,
	testId,
	title,
}: {
	/** The buttons, given the form's id for their `form` attribute. */
	actions: (form: string) => ReactNode;
	children: ReactNode;
	message: string;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
	testId: string;
	/** The drawer's heading. */
	title: string;
}) {
	const id = useId();
	const inDrawer = useCredenzaMode() === "drawer";
	const row = <div className="ch-form__row">{actions(id)}</div>;
	const form = (
		<form className="ch-form" data-testid={testId} id={id} onSubmit={onSubmit}>
			{children}
			{inDrawer ? null : (
				<>
					{row}
					<ChatFormNote message={message} />
				</>
			)}
		</form>
	);
	if (!inDrawer) {
		return form;
	}
	return (
		<CredenzaContent
			className="ch-sheet"
			footer={
				<div className="ch-sheet__foot">
					<ChatFormNote message={message} />
					{row}
				</div>
			}
			header={
				<CredenzaTitle className="ch-sheet__title">{title}</CredenzaTitle>
			}
		>
			{form}
		</CredenzaContent>
	);
}

/** The dropdown's value for a ban: no length. */
const BAN = "ban";

const MUTE_LENGTHS: DropdownOption<string>[] = [
	...CHAT_MUTE_PRESETS.map((preset) => ({
		label: preset.label,
		value: String(preset.minutes),
	})),
	{ label: "Ban from chat", value: BAN },
];

export function ChatMuteForm({
	name,
	onCancel,
	onDone,
	steamId,
}: {
	/** The merc's name, for the button's words. */
	name: string;
	onCancel: () => void;
	/** Called with the admin view as it is after the mute. */
	onDone: (view: ChatModAnswer) => void;
	steamId: string;
}) {
	const [length, setLength] = useState(String(CHAT_MUTE_PRESETS[1].minutes));
	const [reason, setReason] = useState("");
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const minutes = length === BAN ? null : Number(length);
		const problem = chatMuteProblem(minutes, reason);
		if (problem) {
			setMessage(problem);
			return;
		}
		setSaving(true);
		const answer = await muteChatMerc({ minutes, reason, steamId });
		setSaving(false);
		if (answer.ok) {
			onDone(answer.data);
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
						{length === BAN ? `Ban ${name}` : `Mute ${name}`}
					</button>
					<button className="ch-btn" onClick={onCancel} type="button">
						Cancel
					</button>
				</>
			)}
			message={message}
			onSubmit={submit}
			testId="chat-mute-form"
			title={`Mute ${name}`}
		>
			<TfDropdown
				label="How long"
				onChange={setLength}
				options={MUTE_LENGTHS}
				size="sm"
				value={length}
			/>
			<label>
				<span>Reason (the merc sees it)</span>
				<input
					maxLength={CHAT_REASON_MAX}
					onChange={(event) => setReason(event.target.value)}
					required
					type="text"
					value={reason}
				/>
			</label>
		</ChatForm>
	);
}
