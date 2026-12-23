"use client";

import { useState } from "react";

import { BackupCodes } from "./backup-codes";
import { groupSecret, totpSecret } from "./format";
import { QrCode } from "./qr-code";
import {
	ActionError,
	PasswordPrompt,
	SecuritySection,
	TextField,
} from "./security-parts";
import type { TotpSetup, TwoFactorProps } from "./types";
import { useAction } from "./use-action";

type Intent = "enable" | "disable" | "codes";

type Step =
	| { kind: "idle" }
	| { kind: "password"; intent: Intent }
	| { kind: "setup"; setup: TotpSetup }
	| { kind: "codes"; codes: string[] };

const PROMPT_LABEL: Record<Intent, string> = {
	codes: "Make new codes",
	disable: "Turn it off",
	enable: "Continue",
};

function SetupStep({
	onCancel,
	onVerified,
	onVerify,
	setup,
}: {
	onCancel: () => void;
	onVerified: () => void;
	onVerify: TwoFactorProps["onVerify"];
	setup: TotpSetup;
}) {
	const [code, setCode] = useState("");
	const { error, pending, run } = useAction();
	const secret = totpSecret(setup.totpUri);
	return (
		<form
			className="rn-sec__form"
			onSubmit={async (event) => {
				event.preventDefault();
				const done = await run(async () => {
					await onVerify(code.replace(/\s/g, ""));
					return true;
				});
				if (done) {
					onVerified();
				}
			}}
		>
			<ol className="rn-sec__steps">
				<li>Scan this code with an authenticator app.</li>
				<li>Type the six-digit code the app shows.</li>
			</ol>
			<div className="rn-sec__setup">
				<QrCode
					label="QR code for your authenticator app"
					value={setup.totpUri}
				/>
				{secret ? (
					<div className="rn-sec__secret">
						<span>Cannot scan? Type this key:</span>
						<code>{groupSecret(secret)}</code>
					</div>
				) : null}
			</div>
			<TextField
				autoComplete="one-time-code"
				inputMode="numeric"
				label="Code from the app"
				maxLength={8}
				name="totp"
				onChange={setCode}
				value={code}
			/>
			<ActionError message={error} />
			<div className="rn-sec__actions">
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					disabled={pending || code.trim().length < 6}
					type="submit"
				>
					{pending ? "Checking" : "Turn it on"}
				</button>
				<button className="rn-textlink" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
		</form>
	);
}

/** Authenticator app codes, recovery codes, and turning it off. */
export function TwoFactorSection(props: TwoFactorProps) {
	const [step, setStep] = useState<Step>({ kind: "idle" });
	const [pendingCodes, setPendingCodes] = useState<string[]>([]);
	const { clear, error, pending, run } = useAction();
	const idle = () => {
		clear();
		setStep({ kind: "idle" });
	};

	const act = async (intent: Intent, password: string) => {
		if (intent === "enable") {
			const setup = await run(() => props.onStart(password));
			if (setup) {
				setPendingCodes(setup.backupCodes);
				setStep({ kind: "setup", setup });
			}
		} else if (intent === "disable") {
			const done = await run(async () => {
				await props.onDisable(password);
				return true;
			});
			if (done) {
				idle();
			}
		} else {
			const codes = await run(() => props.onRegenerateBackupCodes(password));
			if (codes) {
				setStep({ codes, kind: "codes" });
			}
		}
	};

	const begin = (intent: Intent) => {
		clear();
		if (props.needsPassword) {
			setStep({ intent, kind: "password" });
		} else {
			act(intent, "");
		}
	};

	return (
		<SecuritySection
			id="two-factor"
			lead="An app on your phone shows a new code every 30 seconds. Renown asks for it after your password, and before changes to how you sign in."
			status={{ label: props.enabled ? "On" : "Off", on: props.enabled }}
			title="Authenticator app"
		>
			{step.kind === "idle" ? (
				<>
					{props.enabled && typeof props.codesLeft === "number" ? (
						<p>
							{props.codesLeft === 1
								? "1 recovery code left."
								: `${props.codesLeft} recovery codes left.`}
						</p>
					) : null}
					<ActionError message={error} />
					<div className="rn-sec__actions">
						{props.enabled ? (
							<>
								<button
									className="rn-btn rn-btn--sm"
									disabled={pending}
									onClick={() => begin("codes")}
									type="button"
								>
									New recovery codes
								</button>
								<button
									className="rn-btn rn-btn--sm rn-btn--red"
									disabled={pending}
									onClick={() => begin("disable")}
									type="button"
								>
									Turn off
								</button>
							</>
						) : (
							<button
								className="rn-btn rn-btn--sm rn-btn--go"
								disabled={pending}
								onClick={() => begin("enable")}
								type="button"
							>
								Turn on
							</button>
						)}
					</div>
				</>
			) : null}
			{step.kind === "password" ? (
				<PasswordPrompt
					error={error}
					onCancel={idle}
					onSubmit={(password) => act(step.intent, password)}
					pending={pending}
					submitLabel={PROMPT_LABEL[step.intent]}
				/>
			) : null}
			{step.kind === "setup" ? (
				<SetupStep
					onCancel={idle}
					onVerified={() => setStep({ codes: pendingCodes, kind: "codes" })}
					onVerify={props.onVerify}
					setup={step.setup}
				/>
			) : null}
			{step.kind === "codes" ? (
				<BackupCodes
					codes={step.codes}
					onDone={() => {
						idle();
						props.onCodesSaved?.();
					}}
				/>
			) : null}
		</SecuritySection>
	);
}
