"use client";

// How long a merc may not write in chat, and why: the sheet behind "Mute
// writer", "Mute or ban" and the Steam ID form. It shows the mute or ban they
// have; one that lasts longer is replaced only after a second press. The API
// checks the role and the values again (game-data chat-moderation.ts).

import {
	CHAT_MUTE_PRESETS,
	CHAT_REASON_MAX,
	type ChatModAnswer,
	type ChatStanding,
	chatMuteProblem,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { muteChatMerc } from "../chat/chat-api";
import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { standingWords } from "./admin-api";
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
	/** The mute or ban they have now, when the page knows it. */
	standing?: ChatStanding | null;
	steamId: string;
}

/** The sheet itself: `busy` while the mute is sent, so it stays open. */
export function MuteCard({
	busy,
	length,
	onClose,
	onLength,
	onReason,
	onSubmit,
	problem,
	reason,
	replaces,
	standing,
	target,
}: Readonly<{
	busy: boolean;
	/** Minutes, or `BAN`. */
	length: string;
	onClose: () => void;
	onLength: (next: string) => void;
	onReason: (next: string) => void;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
	problem: string | null;
	reason: string;
	/** The next press replaces the standing one. */
	replaces: boolean;
	/** The mute or ban they have now, in words. */
	standing: string | null;
	target: MuteTarget;
}>) {
	return (
		<StaffSheet
			busy={busy}
			onClose={onClose}
			title={`Mute or ban ${target.name}`}
		>
			<form
				className="rn-staffsheet__form"
				data-testid="staff-mute"
				onSubmit={onSubmit}
			>
				{target.name === target.steamId ? null : <p>{target.steamId}</p>}
				{standing ? <p>{standing}</p> : null}
				<TfDropdown
					disabled={busy}
					label="How long"
					onChange={onLength}
					options={LENGTHS}
					size="sm"
					value={length}
				/>
				<label>
					Reason (the merc sees it)
					<input
						className="rn-input"
						maxLength={CHAT_REASON_MAX}
						onChange={(event) => onReason(event.target.value)}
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
					<button className="rn-btn rn-btn--red" disabled={busy} type="submit">
						{replaces
							? "Replace it"
							: `${length === BAN ? "Ban" : "Mute"} ${target.name}`}
					</button>
					<button
						className="rn-btn"
						disabled={busy}
						onClick={onClose}
						type="button"
					>
						Cancel
					</button>
				</div>
			</form>
		</StaffSheet>
	);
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
	/** The longer mute or ban the API refused to shorten. */
	const [longer, setLonger] = useState<ChatStanding | null>(null);
	const zone = useTimeZone();
	const standing = longer ?? target.standing;

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const minutes = length === BAN ? null : Number(length);
		const found = chatMuteProblem(minutes, reason);
		if (found) {
			setProblem(found);
			return;
		}
		setSaving(true);
		const { result: answer, standing: kept } = await muteChatMerc({
			minutes,
			...(longer ? { over: longer.at } : {}),
			reason,
			steamId: target.steamId,
		});
		setSaving(false);
		if (!answer.ok) {
			setProblem(answer.error);
			setLonger(kept);
			return;
		}
		// The name the API found for a Steam ID typed in by hand.
		const name =
			answer.data.mutes.find((row) => row.steamId === target.steamId)?.name ??
			target.name;
		onDone(answer.data, `${name} can no longer write in chat.`);
	};

	return (
		<MuteCard
			busy={saving}
			length={length}
			onClose={onClose}
			onLength={setLength}
			onReason={setReason}
			onSubmit={submit}
			problem={problem}
			reason={reason}
			replaces={longer !== null}
			standing={standing ? standingWords(standing, zone) : null}
			target={target}
		/>
	);
}
