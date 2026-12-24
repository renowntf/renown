"use client";

// Staff mark one saved run invalid, or valid again, with a reason for the
// staff log. The API checks the role again and moves the boards, personal
// bests and the feed (apps/server timer-invalid.ts).

import { TIMER_MARK_REASON_MAX, type TimerInvalid } from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { adminWrite } from "../admin/admin-api";
import { StaffSheet } from "../admin/staff-sheet";

export function RunMark({
	invalid,
	onMarked,
	runId,
}: Readonly<{
	invalid: TimerInvalid | null;
	/** The run's new mark, once the API kept it. */
	onMarked: (invalid: TimerInvalid | null) => void;
	runId: string;
}>) {
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const valid = invalid !== null;
	const title = valid ? "Mark run valid" : "Mark run invalid";

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const why = reason.trim();
		if (!why) {
			setProblem("Give a reason");
			return;
		}
		setSaving(true);
		const failed = await adminWrite(
			`/api/renown/timer/runs/${encodeURIComponent(runId)}/validity`,
			{ reason: why, valid }
		);
		setSaving(false);
		if (failed) {
			setProblem(failed);
			return;
		}
		setOpen(false);
		setReason("");
		setProblem(null);
		onMarked(valid ? null : { reason: "staff", wave: 0 });
	};

	return (
		<>
			<button
				className="rn-btn rn-btn--sm"
				onClick={() => setOpen(true)}
				type="button"
			>
				{title}
			</button>
			{open ? (
				<StaffSheet onClose={() => setOpen(false)} title={title}>
					<form
						className="rn-staffsheet__form"
						data-testid="staff-run-mark"
						onSubmit={submit}
					>
						<p>
							{valid
								? "The run counts again: it goes back on the boards and can be a record."
								: "The run stays saved, but leaves the boards, the records and the squad's personal bests."}
						</p>
						<label>
							Reason (only staff see it)
							<input
								className="rn-input"
								maxLength={TIMER_MARK_REASON_MAX}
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
								className={`rn-btn rn-btn--${valid ? "blu" : "red"}`}
								disabled={saving}
								type="submit"
							>
								{title}
							</button>
							<button
								className="rn-btn"
								onClick={() => setOpen(false)}
								type="button"
							>
								Cancel
							</button>
						</div>
					</form>
				</StaffSheet>
			) : null}
		</>
	);
}
