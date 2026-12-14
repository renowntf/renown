"use client";

// The report form (app/report): the player says what went wrong and the form
// attaches what leads staff to it on its own: the error id (from the error
// screen, else this tab's last error), the match id, the API calls of the
// last steps, the page they came from, this build and the browser. The API
// adds the signed-in account and its Steam id. The draft stays in the tab,
// so Back and Forward keep it; it goes once sent.

import { env } from "@renown/env/web";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";

import { TfDropdown } from "@/components/portal/tf-dropdown";
import { BUILD_CONTEXT, clientContext } from "@/lib/trace/trace-send";
import {
	lastErrorId,
	readCrumbs,
	readRequestIds,
	sessionStore,
} from "@/lib/trace/trace-trail";

import { CopyId } from "./copy-id";

import "../../styles/trace.css";

type Category = "account" | "bug" | "match" | "other" | "reward";

const CATEGORIES: readonly { label: string; value: Category }[] = [
	{ label: "The site broke", value: "bug" },
	{ label: "A match or a game server", value: "match" },
	{ label: "A reward did not arrive", value: "reward" },
	{ label: "Signing in or my account", value: "account" },
	{ label: "Something else", value: "other" },
];

const DRAFT_KEY = "rn-report-draft";

interface Draft {
	category: Category;
	text: string;
}

function readDraft(): Draft | null {
	try {
		const draft = JSON.parse(sessionStore()?.getItem(DRAFT_KEY) ?? "null");
		const known = CATEGORIES.some((item) => item.value === draft?.category);
		return known && typeof draft.text === "string" ? draft : null;
	} catch {
		return null;
	}
}

function saveDraft(draft: Draft | null) {
	try {
		const store = sessionStore();
		if (draft) {
			store?.setItem(DRAFT_KEY, JSON.stringify(draft));
		} else {
			window.sessionStorage.removeItem(DRAFT_KEY);
		}
	} catch {
		// Storage refused: the draft lives only on the page.
	}
}

/** The page the player was on before this one, from the tab's trail. */
function cameFrom(): string | null {
	const pages = readCrumbs(sessionStore()).filter(
		(crumb) => crumb.type === "nav" && crumb.text !== "/report"
	);
	return pages.at(-1)?.text ?? null;
}

async function sendReport(body: object): Promise<string> {
	const response = await fetch(
		new URL("/api/renown/reports", env.NEXT_PUBLIC_SERVER_URL),
		{
			body: JSON.stringify(body),
			credentials: "include",
			headers: { "content-type": "application/json" },
			method: "POST",
		}
	);
	const answer = (await response.json().catch(() => null)) as {
		error?: string;
		reportId?: string;
	} | null;
	if (response.ok && answer?.reportId) {
		return answer.reportId;
	}
	if (response.status === 400) {
		throw new Error("Write a few words about what went wrong.");
	}
	throw new Error(
		answer?.error ?? "The report did not go through. Try again in a minute."
	);
}

export function ReportForm({
	errorId: givenErrorId,
	matchId,
}: {
	errorId: string | null;
	matchId: string | null;
}) {
	const [category, setCategory] = useState<Category>(
		givenErrorId ? "bug" : matchId ? "match" : "bug"
	);
	const [text, setText] = useState("");
	const [errorId, setErrorId] = useState(givenErrorId);
	const [from, setFrom] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	const [reportId, setReportId] = useState<string | null>(null);

	useEffect(() => {
		const draft = readDraft();
		if (draft) {
			setCategory(draft.category);
			setText(draft.text);
		}
		setErrorId((given) => given ?? lastErrorId(sessionStore()));
		setFrom(cameFrom());
	}, []);

	function edit(next: Partial<Draft>) {
		const draft = { category, text, ...next };
		setCategory(draft.category);
		setText(draft.text);
		saveDraft(draft);
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		setSending(true);
		setProblem(null);
		const store = sessionStore();
		try {
			const id = await sendReport({
				breadcrumbs: readCrumbs(store),
				build: BUILD_CONTEXT,
				category,
				client: clientContext(),
				...(errorId ? { errorId } : {}),
				...(matchId ? { matchId } : {}),
				requestIds: readRequestIds(store),
				route: (from ?? "/report").slice(0, 300),
				text,
				url: window.location.pathname,
			});
			saveDraft(null);
			setReportId(id);
		} catch (error) {
			setProblem(error instanceof Error ? error.message : String(error));
		} finally {
			setSending(false);
		}
	}

	if (reportId) {
		return (
			<section
				aria-labelledby="renown-report-sent"
				className="rn-paper rn-form"
				data-testid="report-sent"
			>
				<p className="rn-eyebrow">Report filed</p>
				<h1 id="renown-report-sent">Thanks, it is with staff</h1>
				<p>
					Staff read every report. If you talk to them on Discord, give them
					this id: it leads straight to your report and what happened.
				</p>
				<p className="rn-form__fact">
					<span>Report id</span>
					<b>{reportId}</b>
				</p>
				<div className="rn-form__row rn-form__row--pair">
					<CopyId id={reportId} label="Copy report id" />
					<Link className="rn-btn rn-btn--go" href="/">
						Back to Play
					</Link>
				</div>
			</section>
		);
	}

	return (
		<section
			aria-labelledby="renown-report-title"
			className="rn-paper rn-form rn-form--wide"
		>
			<p className="rn-eyebrow">Report a problem</p>
			<h1 id="renown-report-title">What went wrong?</h1>
			<form onSubmit={submit}>
				<TfDropdown
					label="About"
					onChange={(value) => edit({ category: value })}
					options={CATEGORIES}
					value={category}
				/>
				<label>
					What happened
					<textarea
						className="rn-input rn-report__text"
						maxLength={2000}
						minLength={3}
						name="text"
						onChange={(event) => edit({ text: event.target.value })}
						placeholder="What you did, what you expected and what you saw instead."
						required
						rows={5}
						value={text}
					/>
				</label>
				<dl aria-label="Sent with the report" className="rn-report__attached">
					{errorId ? (
						<div>
							<dt>Error id</dt>
							<dd>{errorId}</dd>
						</div>
					) : null}
					{matchId ? (
						<div>
							<dt>Match id</dt>
							<dd>{matchId}</dd>
						</div>
					) : null}
					<div>
						<dt>Build</dt>
						<dd>{BUILD_CONTEXT.version ?? BUILD_CONTEXT.id}</dd>
					</div>
					{from ? (
						<div>
							<dt>Page</dt>
							<dd>{from}</dd>
						</div>
					) : null}
				</dl>
				<p className="rn-report__note">
					Sent with it: your account if you are signed in, your browser, and the
					pages and buttons of your last few steps on this tab. Never what you
					typed elsewhere.
				</p>
				{problem ? (
					<p className="rn-field__error" role="alert">
						{problem}
					</p>
				) : null}
				<button
					className="rn-btn rn-btn--go"
					disabled={sending || text.trim().length < 3}
					type="submit"
				>
					{sending ? "Sending" : "Send report"}
				</button>
			</form>
		</section>
	);
}
