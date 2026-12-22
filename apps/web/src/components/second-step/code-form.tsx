"use client";

// The field for a six-digit app code, or for a recovery code when the phone
// is gone. The confirm sheet, the admin door and the sign-in page share it.

import { type ReactNode, useId, useState } from "react";

import { useAction } from "../security/use-action";

import "../../styles/views/second-step.css";

export type CodeKind = "app" | "recovery";

const APP_CODE = /^\d{6}$/;
const SPACES = /\s/g;

export function CodeForm({
	autoFocus = false,
	canRecover,
	children,
	onSend,
	submitLabel,
}: Readonly<{
	autoFocus?: boolean;
	/** Whether a recovery code is worth offering. */
	canRecover: boolean;
	/** More buttons beside the one that sends the code. */
	children?: ReactNode;
	/** Checks the code; throws an Error with words for the person. */
	onSend: (kind: CodeKind, code: string) => Promise<void>;
	submitLabel: string;
}>) {
	const id = useId();
	const [kind, setKind] = useState<CodeKind>("app");
	const [typed, setTyped] = useState("");
	const { clear, error, pending, run } = useAction();
	const code = typed.replace(SPACES, "");
	const isApp = kind === "app";
	const isReady = isApp ? APP_CODE.test(code) : code.length > 0;
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				if (!isReady || pending) {
					return;
				}
				await run(() => onSend(kind, code));
				setTyped("");
			}}
		>
			<label htmlFor={id}>
				{isApp ? "Code from your authenticator app" : "Recovery code"}
				<input
					autoCapitalize="none"
					autoComplete={isApp ? "one-time-code" : "off"}
					autoCorrect="off"
					// biome-ignore lint/a11y/noAutofocus: the code is all this asks for
					autoFocus={autoFocus}
					className="rn-input"
					data-testid="step-code"
					id={id}
					inputMode={isApp ? "numeric" : "text"}
					key={kind}
					maxLength={isApp ? 7 : 32}
					name={isApp ? "totp" : "recovery-code"}
					onChange={(event) => setTyped(event.target.value)}
					spellCheck={false}
					type="text"
					value={typed}
				/>
			</label>
			{error ? (
				<p className="rn-field__error" role="alert">
					{error}
				</p>
			) : null}
			<div className="rn-step__buttons">
				<button
					className="rn-btn rn-btn--go"
					disabled={!isReady || pending}
					type="submit"
				>
					{pending ? "Checking" : submitLabel}
				</button>
				{children}
			</div>
			{canRecover ? (
				<button
					className="rn-textlink"
					onClick={() => {
						clear();
						setTyped("");
						setKind(isApp ? "recovery" : "app");
					}}
					type="button"
				>
					{isApp ? "Lost your phone? Use a recovery code" : "Use the app's code"}
				</button>
			) : null}
		</form>
	);
}
