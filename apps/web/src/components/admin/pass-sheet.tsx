"use client";

// Giving a merc the Renown Pass and ending one, from the Players page. The
// Pass is not sold yet, so this is how one is tested. The API checks the
// admin role and the values again, and keeps who, when and why
// (apps/server/src/routes/admin-pass.ts).

import { PASS_DAYS_MAX } from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { adminWrite } from "./admin-api";
import { Refused } from "./admin-wait";
import { StaffSheet } from "./staff-sheet";

/** One month, as the Pass is priced. */
const DEFAULT_DAYS = 30;
/** As much as the API keeps of a reason. */
const REASON_MAX = 200;

export interface PassChange {
	/** The merc has a Pass now, so the sheet ends it. */
	holds: boolean;
	name: string;
	steamId: string;
}

/** The sheet itself: `busy` while the change is sent, so it stays open. */
export function PassCard({
	busy,
	days,
	holds,
	name,
	onClose,
	onDays,
	onReason,
	onSubmit,
	reason,
	refusal,
}: Readonly<{
	busy: boolean;
	days: string;
	holds: boolean;
	name: string;
	onClose: () => void;
	onDays: (next: string) => void;
	onReason: (next: string) => void;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
	reason: string;
	refusal: string | null;
}>) {
	return (
		<StaffSheet
			busy={busy}
			onClose={onClose}
			title={holds ? `End the Pass of ${name}?` : `Give ${name} a Pass`}
		>
			<form
				className="rn-staffsheet__form"
				data-testid="staff-pass"
				onSubmit={onSubmit}
			>
				<p>
					{holds
						? "Their private server closes when the run in progress is over."
						: "Nobody is charged. The Pass opens private servers and ends by itself."}
				</p>
				{holds ? null : (
					<label>
						Days
						<input
							className="rn-input"
							inputMode="numeric"
							max={PASS_DAYS_MAX}
							min={1}
							onChange={(event) => onDays(event.target.value)}
							required
							step={1}
							type="number"
							value={days}
						/>
					</label>
				)}
				<label>
					Reason (staff see it in the log)
					<input
						className="rn-input"
						maxLength={REASON_MAX}
						onChange={(event) => onReason(event.target.value)}
						type="text"
						value={reason}
					/>
				</label>
				{refusal ? <Refused text={refusal} /> : null}
				<div className="rn-staffsheet__buttons">
					<button
						className={`rn-btn rn-btn--${holds ? "red" : "blu"}`}
						disabled={busy}
						type="submit"
					>
						{holds ? "End Pass" : "Give Pass"}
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

export function PassSheet({
	change: { holds, name, steamId },
	onClose,
	onDone,
}: Readonly<{
	change: PassChange;
	onClose: () => void;
	onDone: (done: string) => void;
}>) {
	const [days, setDays] = useState(String(DEFAULT_DAYS));
	const [reason, setReason] = useState("");
	const [refusal, setRefusal] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		setRefusal(null);
		const error = await adminWrite(
			`/api/renown/admin/players/${steamId}/pass`,
			holds
				? { action: "end", reason }
				: { action: "give", days: Number(days), reason }
		);
		setSaving(false);
		if (error) {
			setRefusal(error);
			return;
		}
		onDone(
			holds
				? `${name} has no Renown Pass now.`
				: `${name} has a Renown Pass for ${days} ${days === "1" ? "day" : "days"}.`
		);
	};

	return (
		<PassCard
			busy={saving}
			days={days}
			holds={holds}
			name={name}
			onClose={onClose}
			onDays={setDays}
			onReason={setReason}
			onSubmit={submit}
			reason={reason}
			refusal={refusal}
		/>
	);
}
