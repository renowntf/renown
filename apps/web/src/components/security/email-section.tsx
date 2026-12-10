"use client";

import { useState } from "react";

import { ActionError, SecuritySection, TextField } from "./security-parts";
import type { EmailProps } from "./types";
import { useAction } from "./use-action";

/** The account's address: see it, confirm it, change or add it. */
export function EmailSection(props: EmailProps) {
	const [next, setNext] = useState("");
	const [sentTo, setSentTo] = useState<string | null>(null);
	const [resent, setResent] = useState(false);
	const change = useAction();
	const resend = useAction();
	const hasEmail = props.email !== null;

	let status: { label: string; on: boolean } = { label: "None", on: false };
	if (hasEmail) {
		status = props.verified
			? { label: "Confirmed", on: true }
			: { label: "Not confirmed", on: false };
	}

	return (
		<SecuritySection
			id="email"
			lead={
				hasEmail
					? "Where Renown sends sign-in codes, reset links and security alerts."
					: "Steam gives Renown no email address. Add one to get sign-in codes, reset links and security alerts."
			}
			status={status}
			title={hasEmail ? "Email" : "Add an email"}
		>
			{hasEmail ? (
				<div className="rn-form__fact">
					<span>Address</span>
					<b className="rn-sec__address">{props.email}</b>
				</div>
			) : null}
			{hasEmail && !props.verified && props.onResendVerification ? (
				<div className="rn-sec__actions">
					<button
						className="rn-btn rn-btn--sm"
						disabled={resend.pending || resent}
						onClick={async () => {
							const done = await resend.run(async () => {
								await props.onResendVerification?.();
								return true;
							});
							setResent(Boolean(done));
						}}
						type="button"
					>
						{resent ? "Link sent" : "Send the confirm link again"}
					</button>
					<ActionError message={resend.error} />
				</div>
			) : null}
			{sentTo ? (
				<p className="rn-sec__note" role="status">
					Check {sentTo} for a link. The change happens once you press it.
				</p>
			) : (
				<form
					className="rn-sec__form"
					onSubmit={async (event) => {
						event.preventDefault();
						const address = next.trim();
						const done = await change.run(async () => {
							await props.onChange(address);
							return true;
						});
						if (done) {
							setSentTo(address);
							setNext("");
						}
					}}
				>
					<TextField
						autoComplete="email"
						inputMode="email"
						label={hasEmail ? "New address" : "Your address"}
						name="new-email"
						onChange={setNext}
						type="email"
						value={next}
					/>
					<ActionError message={change.error} />
					<div className="rn-sec__actions">
						<button
							className="rn-btn rn-btn--sm"
							disabled={change.pending || !next.includes("@")}
							type="submit"
						>
							{hasEmail ? "Change email" : "Add email"}
						</button>
					</div>
				</form>
			)}
		</SecuritySection>
	);
}
