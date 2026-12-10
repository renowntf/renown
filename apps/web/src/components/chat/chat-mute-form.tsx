"use client";

// The mute sheet (game-data chat-moderation.ts): how long, and why. Used on
// a line in the chat and in the admin view. The API checks the admin role
// and the values again; this form only saves a round trip.

import {
	CHAT_MUTE_PRESETS,
	CHAT_REASON_MAX,
	type ChatModAnswer,
	chatMuteProblem,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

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
		<form className="ch-form" data-testid="chat-mute-form" onSubmit={submit}>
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
			<div className="ch-form__row">
				<button className="ch-btn ch-btn--red" disabled={saving} type="submit">
					{length === BAN ? `Ban ${name}` : `Mute ${name}`}
				</button>
				<button className="ch-btn" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
			<ChatFormNote message={message} />
		</form>
	);
}
