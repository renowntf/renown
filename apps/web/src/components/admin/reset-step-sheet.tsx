"use client";

// An owner takes away the two-step sign-in of someone who lost their device
// and their recovery codes. It needs a reason, which the log keeps, and the
// API asks the owner to confirm it's them every time.

import { useId, useState } from "react";

import { adminWrite } from "./admin-api";
import { Refused } from "./admin-wait";
import { StaffQuestion } from "./staff-sheet";

/** The API takes a reason of 3 to 200 letters. */
const SHORTEST = 3;
const LONGEST = 200;

export function ResetStepSheet({
	member,
	onClose,
	onDone,
}: Readonly<{
	member: { name: string; userId: string };
	onClose: () => void;
	onDone: (done: string) => void;
}>) {
	const { name, userId } = member;
	const id = useId();
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const act = async () => {
		if (reason.trim().length < SHORTEST) {
			setRefusal("Say why first. The log keeps it.");
			return;
		}
		setBusy(true);
		setRefusal(null);
		const error = await adminWrite(
			`/api/renown/admin/team/${encodeURIComponent(userId)}/second-step/reset`,
			{ reason: reason.trim() }
		);
		setBusy(false);
		if (error) {
			setRefusal(error);
			return;
		}
		onDone(`${name} was signed out and has to set up two-step sign-in again.`);
	};
	return (
		<StaffQuestion
			act="Reset it"
			busy={busy}
			look="red"
			onAct={act}
			onClose={onClose}
			title={`Reset two-step sign-in for ${name}?`}
		>
			<p>
				Only for a lost device. Make sure it is really {name} who asks. Their
				app, passkeys and recovery codes stop working, and they are signed out
				everywhere.
			</p>
			<label htmlFor={id}>
				Reason
				<input
					autoComplete="off"
					className="rn-input"
					id={id}
					maxLength={LONGEST}
					onChange={(event) => setReason(event.target.value)}
					type="text"
					value={reason}
				/>
			</label>
			{refusal ? <Refused text={refusal} /> : null}
		</StaffQuestion>
	);
}
