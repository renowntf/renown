"use client";

// How long a merc may not write in chat, and why: the sheet behind "Mute
// writer", "Mute or ban" and the Steam ID form. The API checks the role and
// the values again (game-data chat-moderation.ts).

import {
	CHAT_MUTE_PRESETS,
	CHAT_REASON_MAX,
	type ChatModAnswer,
	chatMuteProblem,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { muteChatMerc } from "../chat/chat-api";
import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { StaffSheet } from "./staff-sheet";

/** The dropdown's value for a ban: no length. */
const BAN = "ban";

const LENGTHS: DropdownOption<string>[] = [
	...CHAT_MUTE_PRESETS.map((preset) => ({
		label: preset.label,
		value: String(preset.minutes),
	})),
	{ label: "Ban from chat", value: BAN },
];

export interface MuteTarget {
	name: string;
	steamId: string;
}

export function MuteSheet({
	onClose,
	onDone,
	target,
}: Readonly<{
	onClose: () => void;
	/** The moderation answer after the mute, and the words for it. */
	onDone: (view: ChatModAnswer, done: string) => void;
	target: MuteTarget;
}>) {
	const [length, setLength] = useState(String(CHAT_MUTE_PRESETS[1].minutes));
	const [reason, setReason] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const minutes = length === BAN ? null : Number(length);
		const found = chatMuteProblem(minutes, reason);
		if (found) {
			setProblem(found);
			return;
		}
		setSaving(true);
		const answer = await muteChatMerc({
			minutes,
			reason,
			steamId: target.steamId,
		});
		setSaving(false);
		if (!answer.ok) {
			setProblem(answer.error);
			return;
		}
		// The name the API found for a Steam ID typed in by hand.
		const name =
			answer.data.mutes.find((row) => row.steamId === target.steamId)?.name ??
			target.name;
		onDone(answer.data, `${name} can no longer write in chat.`);
	};

	return (
		<StaffSheet onClose={onClose} title={`Mute or ban ${target.name}`}>
			<form
				className="rn-staffsheet__form"
				data-testid="staff-mute"
				onSubmit={submit}
			>
				{target.name === target.steamId ? null : <p>{target.steamId}</p>}
				<TfDropdown
					label="How long"
					onChange={setLength}
					options={LENGTHS}
					size="sm"
					value={length}
				/>
				<label>
					Reason (the merc sees it)
					<input
						className="rn-input"
						maxLength={CHAT_REASON_MAX}
						onChange={(event) => setReason(event.target.value)}
						required
						type="text"
						value={reason}
					/>
				</label>
				{problem ? (
					<p className="rn-staffsheet__problem" role="alert">
						{problem}
					</p>
				) : null}
				<div className="rn-staffsheet__buttons">
					<button
						className="rn-btn rn-btn--red"
						disabled={saving}
						type="submit"
					>
						{length === BAN ? "Ban" : "Mute"} {target.name}
					</button>
					<button className="rn-btn" onClick={onClose} type="button">
						Cancel
					</button>
				</div>
			</form>
		</StaffSheet>
	);
}
