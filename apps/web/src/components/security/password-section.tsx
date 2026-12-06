"use client";

import { useState } from "react";

import { ActionError, SecuritySection, TextField } from "./security-parts";
import type { PasswordProps } from "./types";
import { useAction } from "./use-action";

const MIN_LENGTH = 8;

function problem(next: string, repeat: string): string | null {
	if (next.length > 0 && next.length < MIN_LENGTH) {
		return `A password has at least ${MIN_LENGTH} characters.`;
	}
	if (repeat.length > 0 && next !== repeat) {
		return "The two new passwords are not the same.";
	}
	return null;
}

/** Change the password, or set a first one. */
export function PasswordSection(props: PasswordProps) {
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [repeat, setRepeat] = useState("");
	const [signOutOthers, setSignOutOthers] = useState(true);
	const [saved, setSaved] = useState(false);
	const { error, pending, run } = useAction();
	const settingFirst = !props.hasPassword;
	const { onSet } = props;

	if (settingFirst && !onSet) {
		return (
			<SecuritySection
				id="password"
				lead="Your account signs in with Steam, so it has no password."
				status={{ label: "None", on: false }}
				title="Password"
			>
				{null}
			</SecuritySection>
		);
	}

	const check = problem(next, repeat);
	const ready =
		(settingFirst || current.length > 0) &&
		next.length >= MIN_LENGTH &&
		next === repeat;

	return (
		<SecuritySection
			id="password"
			lead={
				settingFirst
					? "Set a password to sign in with your email as well as Steam."
					: "Pick a new password. Use one you do not use anywhere else."
			}
			status={{ label: settingFirst ? "None" : "Set", on: !settingFirst }}
			title="Password"
		>
			<form
				className="rn-sec__form"
				onSubmit={async (event) => {
					event.preventDefault();
					setSaved(false);
					const done = await run(async () => {
						if (settingFirst && onSet) {
							await onSet(next);
						} else {
							await props.onChange({
								currentPassword: current,
								newPassword: next,
								signOutOthers,
							});
						}
						return true;
					});
					if (done) {
						setCurrent("");
						setNext("");
						setRepeat("");
						setSaved(true);
					}
				}}
			>
				{settingFirst ? null : (
					<TextField
						autoComplete="current-password"
						label="Current password"
						name="current-password"
						onChange={setCurrent}
						type="password"
						value={current}
					/>
				)}
				<TextField
					autoComplete="new-password"
					label="New password"
					name="new-password"
					onChange={setNext}
					type="password"
					value={next}
				/>
				<TextField
					autoComplete="new-password"
					label="New password again"
					name="repeat-password"
					onChange={setRepeat}
					type="password"
					value={repeat}
				/>
				{settingFirst ? null : (
					<label className="rn-sec__check">
						<input
							checked={signOutOthers}
							onChange={(event) => setSignOutOthers(event.target.checked)}
							type="checkbox"
						/>
						Sign out my other devices
					</label>
				)}
				<ActionError message={error ?? check} />
				{saved ? (
					<p className="rn-sec__note" role="status">
						Password saved.
					</p>
				) : null}
				<div className="rn-sec__actions">
					<button
						className="rn-btn rn-btn--sm"
						disabled={pending || !ready}
						type="submit"
					>
						{settingFirst ? "Set password" : "Change password"}
					</button>
				</div>
			</form>
		</SecuritySection>
	);
}
