"use client";

// "Confirm it's you": a dialog on a wide screen, the bottom drawer on a phone
// (staff-sheet.tsx). Passing it sends the waiting call again; closing it
// leaves everything as it was.

import { SECOND_STEP_CODES, type SecondStepAsk } from "@renown/game-data";
import { useRef } from "react";

import { StaffSheet } from "../admin/staff-sheet";
import { StepForm } from "./step-form";
import { SetUpStep, SignInAgain } from "./step-notes";

const TITLES: Record<SecondStepAsk["code"], string> = {
	[SECOND_STEP_CODES.confirm]: "Confirm it's you",
	[SECOND_STEP_CODES.needed]: "Confirm it's you",
	[SECOND_STEP_CODES.setup]: "Set up two-step sign-in",
	[SECOND_STEP_CODES.signInAgain]: "Sign in again",
};

export function StepSheet({
	ask,
	onSettle,
}: Readonly<{ ask: SecondStepAsk; onSettle: (passed: boolean) => void }>) {
	const { action, code } = ask;
	const settled = useRef(false);
	const settle = (passed: boolean) => {
		if (!settled.current) {
			settled.current = true;
			onSettle(passed);
		}
	};
	return (
		<StaffSheet onClose={() => settle(false)} title={TITLES[code]}>
			{code === SECOND_STEP_CODES.setup ? (
				<SetUpStep onGo={() => settle(false)} />
			) : null}
			{code === SECOND_STEP_CODES.signInAgain ? <SignInAgain /> : null}
			{code === SECOND_STEP_CODES.confirm ||
			code === SECOND_STEP_CODES.needed ? (
				<>
					<p>
						{action
							? "This change asks every time."
							: "You won't be asked again for 30 minutes."}
					</p>
					<StepForm action={action} onPassed={() => settle(true)} />
				</>
			) : null}
			<div className="rn-staffsheet__buttons">
				<button
					className="rn-btn"
					onClick={() => settle(false)}
					type="button"
				>
					Cancel
				</button>
			</div>
		</StaffSheet>
	);
}
