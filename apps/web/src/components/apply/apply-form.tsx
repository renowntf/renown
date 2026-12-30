"use client";

// The application form: the merc's own words, and a link to their work when
// the role asks for one. The draft stays in the tab, so Back and a reload
// keep it; it goes once sent.

import {
	APPLICATION_ROLE_INFO,
	APPLICATION_TEXT_MAX,
	APPLICATION_TEXT_MIN,
	APPLICATION_WORK_MAX,
	type ApplicationRole,
	type ApplicationsAnswer,
	applicationProblem,
	parseApplicationInput,
} from "@renown/game-data";
import { type FormEvent, useEffect, useState } from "react";

import { sendApplication } from "./apply-api";

interface Draft {
	text: string;
	work: string;
}

const EMPTY: Draft = { text: "", work: "" };
const draftKey = (role: ApplicationRole) => `rn-apply-draft-${role}`;

function readDraft(role: ApplicationRole): Draft {
	try {
		const draft = JSON.parse(
			window.sessionStorage.getItem(draftKey(role)) ?? "null"
		);
		return typeof draft?.text === "string" && typeof draft.work === "string"
			? { text: draft.text, work: draft.work }
			: EMPTY;
	} catch {
		return EMPTY;
	}
}

function saveDraft(role: ApplicationRole, draft: Draft | null) {
	try {
		if (draft) {
			window.sessionStorage.setItem(draftKey(role), JSON.stringify(draft));
		} else {
			window.sessionStorage.removeItem(draftKey(role));
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}

export function ApplyForm({
	onSent,
	role,
}: Readonly<{
	onSent: (answer: ApplicationsAnswer) => void;
	role: ApplicationRole;
}>) {
	const info = APPLICATION_ROLE_INFO[role];
	const [draft, setDraft] = useState(EMPTY);
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	useEffect(() => setDraft(readDraft(role)), [role]);

	const edit = (next: Partial<Draft>) => {
		const whole = { ...draft, ...next };
		setDraft(whole);
		saveDraft(role, whole);
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const input = parseApplicationInput({ role, ...draft });
		if (!input) {
			setProblem(applicationProblem({ role, ...draft }));
			return;
		}
		setSending(true);
		setProblem(null);
		const sent = await sendApplication(input);
		setSending(false);
		if (sent.kind === "ready") {
			saveDraft(role, null);
			onSent(sent.answer);
			return;
		}
		setProblem(
			sent.kind === "failed" ? sent.error : "Connect Steam first, then send it."
		);
	};

	return (
		<form data-testid="apply-form" noValidate onSubmit={submit}>
			<label>
				{info.ask}
				<textarea
					className="rn-input ap-text"
					maxLength={APPLICATION_TEXT_MAX}
					name="text"
					onChange={(event) => edit({ text: event.target.value })}
					rows={6}
					value={draft.text}
				/>
			</label>
			<p className="ap-count">
				{draft.text.trim().length} of {APPLICATION_TEXT_MAX} letters, at least{" "}
				{APPLICATION_TEXT_MIN}
			</p>
			{info.work ? (
				<label>
					{info.work}
					<input
						autoComplete="off"
						className="rn-input ap-link"
						inputMode="url"
						maxLength={APPLICATION_WORK_MAX}
						name="work"
						onChange={(event) => edit({ work: event.target.value })}
						placeholder="https://"
						type="url"
						value={draft.work}
					/>
				</label>
			) : null}
			{problem ? (
				<p className="rn-field__error" role="alert">
					{problem}
				</p>
			) : null}
			<button className="rn-btn rn-btn--go" disabled={sending} type="submit">
				{sending ? "Sending" : "Send application"}
			</button>
		</form>
	);
}
