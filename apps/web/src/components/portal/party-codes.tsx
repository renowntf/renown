"use client";

// The top of the party sheet: your party's code and invite link to share,
// and the box to join another party with its code (a pasted invite link
// works too). What the sheet was opened for leads, full width and large;
// the other one follows as one quiet line, so the eye has one place to go. A refusal of the API ("No party has this code", "Too many
// tries. Wait a moment.") shows under the box, not as a toast.

import type { PartyStatus } from "@renown/game-data";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { partyInviteUrl } from "../party-view";
import type { PartyState } from "../use-party";

const COPIED_MS = 1800;

/** Your party's code, large, and the invite link under it. */
function YourCode({
	lead,
	party,
	status,
}: {
	/** True when the sheet was opened to invite: the full panel. */
	lead: boolean;
	party: PartyState;
	status: PartyStatus;
}) {
	const code = status.party?.code || null;
	const link = code ? partyInviteUrl(code, window.location.origin) : null;
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) {
			return;
		}
		const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
		return () => window.clearTimeout(timer);
	}, [copied]);
	const making = party.busy("create");

	return (
		<section
			aria-labelledby="pt-code-label"
			className="pt-code"
			data-lead={lead || undefined}
		>
			<h3 id="pt-code-label">Your party code</h3>
			{code ? (
				<div className="pt-code__row">
					<output
						aria-label={`Party code ${code.split("").join(" ")}`}
						className="pt-code__value"
						data-testid="party-code"
					>
						{code}
					</output>
					<button
						className="rn-btn rn-btn--sm pt-code__copy"
						data-copied={copied || undefined}
						data-testid="party-code-copy"
						onClick={async () => setCopied(await party.copyCode())}
						type="button"
					>
						{copied ? (
							<>
								<Check aria-hidden="true" /> Copied
							</>
						) : (
							<>
								<Copy aria-hidden="true" /> Copy code
							</>
						)}
					</button>
				</div>
			) : (
				<div className="pt-code__row">
					<p className="pt-code__none">
						Start your party to get a code friends can type in.
					</p>
					<button
						className="rn-btn rn-btn--sm rn-btn--blu"
						data-testid="party-code-copy"
						disabled={making}
						onClick={async () => setCopied(await party.copyCode())}
						type="button"
					>
						{making ? "Starting" : "Get a code"}
					</button>
				</div>
			)}
			<span className="sr-only" role="status">
				{copied ? "Party code copied" : ""}
			</span>
			<div className="pt-link">
				{lead ? <label htmlFor="pt-link-input">Invite link</label> : null}
				<div>
					{lead ? (
						<input
							className="rn-input"
							id="pt-link-input"
							onFocus={(event) => event.currentTarget.select()}
							placeholder="Made when you copy it"
							readOnly
							value={link ?? ""}
						/>
					) : null}
					<button
						className="rn-btn rn-btn--sm"
						disabled={making}
						onClick={() => void party.copyInviteLink()}
						type="button"
					>
						Copy invite link
					</button>
				</div>
			</div>
		</section>
	);
}

/** The box to join a party with its code or invite link. */
function JoinWithCode({
	autoFocus,
	party,
}: {
	/** True when the sheet was opened to join: the box leads and has focus. */
	autoFocus: boolean;
	party: PartyState;
}) {
	const [typed, setTyped] = useState("");
	const [error, setError] = useState<string | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const joining = party.busy("join-code");
	useEffect(() => {
		if (autoFocus) {
			input.current?.focus();
		}
	}, [autoFocus]);

	return (
		<section
			aria-labelledby="pt-join-label"
			className="pt-join"
			data-lead={autoFocus || undefined}
		>
			<h3 id="pt-join-label">
				{autoFocus ? "Join with code" : "Have a code?"}
			</h3>
			<form
				className="pt-join__row"
				onSubmit={async (event) => {
					event.preventDefault();
					if (!typed.trim() || joining) {
						return;
					}
					setError(null);
					setError(await party.joinByCode(typed));
				}}
			>
				<input
					aria-describedby={error ? "pt-join-error" : undefined}
					aria-invalid={error ? true : undefined}
					aria-label="Party code or invite link"
					autoCapitalize="characters"
					autoComplete="off"
					className="rn-input"
					data-testid="party-join-input"
					enterKeyHint="go"
					maxLength={200}
					onChange={(event) => {
						setTyped(event.target.value);
						setError(null);
					}}
					placeholder="Code or invite link"
					ref={input}
					spellCheck={false}
					value={typed}
				/>
				<button
					aria-busy={joining || undefined}
					className="rn-btn rn-btn--sm rn-btn--go"
					data-testid="party-join-button"
					disabled={!typed.trim() || joining}
					type="submit"
				>
					{joining ? (
						<>
							<span aria-hidden="true" className="pt-join__spin" />
							Joining
						</>
					) : (
						"Join"
					)}
				</button>
			</form>
			{error ? (
				<p className="pt-join__error" id="pt-join-error" role="alert">
					{error}
				</p>
			) : null}
			{!error && autoFocus ? (
				<p className="pt-join__hint">
					Ask the leader for their 8 letter code, or paste their invite link.
				</p>
			) : null}
		</section>
	);
}

export function PartyCodes({
	focusJoin,
	party,
	status,
}: {
	/** True when the sheet was opened to join: the box takes the focus. */
	focusJoin: boolean;
	party: PartyState;
	status: PartyStatus;
}) {
	const join = <JoinWithCode autoFocus={focusJoin} party={party} />;
	const yours = <YourCode lead={!focusJoin} party={party} status={status} />;
	// Opened to join, the box comes first; opened to invite, your code.
	return (
		<div className="pt-codes">
			{focusJoin ? join : yours}
			{focusJoin ? yours : join}
		</div>
	);
}
