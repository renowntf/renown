"use client";

// Pieces every security section is made of: the section frame, a labelled
// input, the error line, a password prompt and a two-press confirm button.
// All on the paper sheet of the stand-alone pages (rn-form).

import { type ReactNode, useId, useState } from "react";

export function SecuritySection({
	children,
	id,
	lead,
	status,
	title,
}: {
	children: ReactNode;
	id: string;
	lead: string;
	/** A stamp beside the title: "On", "Off". */
	status?: { label: string; on: boolean };
	title: string;
}) {
	return (
		<section aria-labelledby={`${id}-title`} className="rn-sec" id={id}>
			<header className="rn-sec__head">
				<h2 id={`${id}-title`}>{title}</h2>
				{status ? (
					<span className={status.on ? "rn-sec__state is-on" : "rn-sec__state"}>
						{status.label}
					</span>
				) : null}
			</header>
			<p>{lead}</p>
			{children}
		</section>
	);
}

export function TextField({
	autoComplete,
	inputMode,
	label,
	maxLength,
	name,
	onChange,
	type = "text",
	value,
}: {
	autoComplete?: string;
	inputMode?: "numeric" | "email" | "text";
	label: string;
	maxLength?: number;
	name: string;
	onChange: (value: string) => void;
	type?: "text" | "email" | "password";
	value: string;
}) {
	const id = useId();
	return (
		<label htmlFor={id}>
			{label}
			<input
				autoComplete={autoComplete}
				className="rn-input"
				id={id}
				inputMode={inputMode}
				maxLength={maxLength}
				name={name}
				onChange={(event) => onChange(event.target.value)}
				type={type}
				value={value}
			/>
		</label>
	);
}

export function ActionError({ message }: { message: string | null }) {
	if (!message) {
		return null;
	}
	return (
		<p className="rn-field__error" role="alert">
			{message}
		</p>
	);
}

/** Asks for the password before a sensitive change. */
export function PasswordPrompt({
	error,
	onCancel,
	onSubmit,
	pending,
	submitLabel,
}: {
	error: string | null;
	onCancel: () => void;
	onSubmit: (password: string) => void;
	pending: boolean;
	submitLabel: string;
}) {
	const [password, setPassword] = useState("");
	return (
		<form
			className="rn-sec__form"
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit(password);
			}}
		>
			<TextField
				autoComplete="current-password"
				label="Your password"
				name="password"
				onChange={setPassword}
				type="password"
				value={password}
			/>
			<ActionError message={error} />
			<div className="rn-sec__actions">
				<button
					className="rn-btn rn-btn--sm"
					disabled={pending || password.length === 0}
					type="submit"
				>
					{pending ? "Checking" : submitLabel}
				</button>
				<button className="rn-textlink" onClick={onCancel} type="button">
					Cancel
				</button>
			</div>
		</form>
	);
}

/** A button that asks "Sure?" on the first press and acts on the second. */
export function ConfirmButton({
	children,
	confirmLabel,
	disabled,
	onConfirm,
}: {
	children: ReactNode;
	confirmLabel: string;
	disabled?: boolean;
	onConfirm: () => void;
}) {
	const [armed, setArmed] = useState(false);
	if (armed) {
		return (
			<span className="rn-sec__confirm">
				<button
					className="rn-btn rn-btn--sm rn-btn--red"
					disabled={disabled}
					onClick={() => {
						setArmed(false);
						onConfirm();
					}}
					type="button"
				>
					{confirmLabel}
				</button>
				<button
					className="rn-textlink"
					onClick={() => setArmed(false)}
					type="button"
				>
					Keep
				</button>
			</span>
		);
	}
	return (
		<button
			className="rn-btn rn-btn--sm"
			disabled={disabled}
			onClick={() => setArmed(true)}
			type="button"
		>
			{children}
		</button>
	);
}
