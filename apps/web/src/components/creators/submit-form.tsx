"use client";

// The form for a Workshop item: its address, and where its missions are. The
// draft stays in the tab, so Back and a reload keep it; it goes once sent.

import {
	SUBMISSION_LINK_MAX,
	type SubmissionsAnswer,
	submissionProblem,
} from "@renown/game-data";
import { type FormEvent, useEffect, useState } from "react";

import { sendSubmission } from "./creators-api";

interface Draft {
	link: string;
	missions: string;
}

const EMPTY: Draft = { link: "", missions: "" };
const DRAFT_KEY = "rn-creator-draft";

function readDraft(): Draft {
	try {
		const draft = JSON.parse(
			window.sessionStorage.getItem(DRAFT_KEY) ?? "null"
		);
		return typeof draft?.link === "string" && typeof draft.missions === "string"
			? { link: draft.link, missions: draft.missions }
			: EMPTY;
	} catch {
		return EMPTY;
	}
}

function saveDraft(draft: Draft | null) {
	try {
		if (draft) {
			window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
		} else {
			window.sessionStorage.removeItem(DRAFT_KEY);
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}

export function SubmitForm({
	onSent,
}: Readonly<{ onSent: (answer: SubmissionsAnswer) => void }>) {
	const [draft, setDraft] = useState(EMPTY);
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	useEffect(() => setDraft(readDraft()), []);

	const edit = (next: Partial<Draft>) => {
		const whole = { ...draft, ...next };
		setDraft(whole);
		saveDraft(whole);
	};

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const wrong = submissionProblem(draft);
		if (wrong) {
			setProblem(wrong);
			return;
		}
		setSending(true);
		setProblem(null);
		const sent = await sendSubmission(draft);
		setSending(false);
		if (sent.kind === "ready") {
			setDraft(EMPTY);
			saveDraft(null);
			onSent(sent.answer);
			return;
		}
		setProblem(
			sent.kind === "failed" ? sent.error : "Connect Steam first, then send it."
		);
	};

	return (
		<form data-testid="submit-form" noValidate onSubmit={submit}>
			<label>
				Address of your Workshop item
				<input
					autoComplete="off"
					className="rn-input"
					inputMode="url"
					maxLength={SUBMISSION_LINK_MAX}
					name="link"
					onChange={(event) => edit({ link: event.target.value })}
					placeholder="https://steamcommunity.com/sharedfiles/filedetails/?id="
					type="url"
					value={draft.link}
				/>
			</label>
			<label>
				Link to its missions (optional)
				<input
					autoComplete="off"
					className="rn-input"
					inputMode="url"
					maxLength={SUBMISSION_LINK_MAX}
					name="missions"
					onChange={(event) => edit({ missions: event.target.value })}
					placeholder="https://"
					type="url"
					value={draft.missions}
				/>
			</label>
			{problem ? (
				<p className="rn-field__error" role="alert">
					{problem}
				</p>
			) : null}
			<button className="rn-btn rn-btn--go" disabled={sending} type="submit">
				{sending ? "Sending" : "Send item"}
			</button>
		</form>
	);
}
