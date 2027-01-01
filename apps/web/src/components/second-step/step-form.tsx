"use client";

// "Confirm it's you" for someone who is signed in: their passkey, a code
// from their app, or a recovery code. It shows only the ways the account has.

import { hasSecondStep, type SecondStepStatus } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import {
	canUsePasskeys,
	confirmWithCode,
	confirmWithPasskey,
	readSecondStep,
} from "@/lib/second-step-api";

import { useAction } from "../security/use-action";
import { CodeForm } from "./code-form";
import { SetUpStep } from "./step-notes";

import "../../styles/views/second-step.css";

export function StepForm({
	action,
	onPassed,
}: Readonly<{
	/** Set when the confirmation counts for this one action only. */
	action: string | null;
	onPassed: () => void;
}>) {
	const [status, setStatus] = useState<SecondStepStatus | null>(null);
	const reading = useAction();
	const passkey = useAction();
	const { run: read } = reading;
	const load = useCallback(async () => {
		const next = await read(readSecondStep);
		if (next) {
			setStatus(next);
		}
	}, [read]);
	useEffect(() => {
		load();
	}, [load]);

	if (!status) {
		return (
			<div className="rn-step">
				{reading.error ? (
					<>
						<p role="alert">{reading.error}</p>
						<div className="rn-step__buttons">
							<button className="rn-btn" onClick={load} type="button">
								Try again
							</button>
						</div>
					</>
				) : (
					<p role="status">Checking your account</p>
				)}
			</div>
		);
	}
	const { codesLeft, methods } = status;
	if (!hasSecondStep(methods)) {
		return <SetUpStep />;
	}
	const showPasskey = methods.passkeys > 0 && canUsePasskeys();
	return (
		<div className="rn-step" data-testid="step-form">
			{showPasskey ? (
				<div className="rn-step__buttons">
					<button
						className="rn-btn rn-btn--go"
						disabled={passkey.pending}
						onClick={async () => {
							const done = await passkey.run(async () => {
								await confirmWithPasskey(action);
								return true;
							});
							if (done) {
								onPassed();
							}
						}}
						type="button"
					>
						{passkey.pending ? "Waiting for your device" : "Use your passkey"}
					</button>
				</div>
			) : null}
			{passkey.error ? (
				<p className="rn-field__error" role="alert">
					{passkey.error}
				</p>
			) : null}
			{methods.app ? (
				<CodeForm
					autoFocus={!showPasskey}
					canRecover={(codesLeft ?? 0) > 0}
					onSend={async (kind, code) => {
						await confirmWithCode(kind, code, action);
						onPassed();
					}}
					submitLabel="Confirm"
				/>
			) : null}
			{methods.app || showPasskey ? null : (
				<p>
					This browser cannot use passkeys. Open Renown in a recent Chrome,
					Edge, Firefox or Safari, on a device that has yours.
				</p>
			)}
		</div>
	);
}
