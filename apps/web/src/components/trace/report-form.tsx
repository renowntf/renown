"use client";

// The report form (app/report): the player says what went wrong and the form
// attaches what leads staff to it on its own: the error id (from the error
// screen, else this tab's last error), the match id, the API calls of the
// last steps, the page they came from, this build and the browser. The API
// adds the signed-in account and its Steam id. The draft stays in the tab for
// this account (or the guest), so Back and Forward keep it; it goes once sent.
// Its id goes with it, so the same draft sent twice is one report
// (report-draft.ts).

import { env } from "@renown/env/web";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { TfDropdown } from "@/components/portal/tf-dropdown";
import { reachRenown } from "@/lib/offline";
import { BUILD_CONTEXT, clientContext } from "@/lib/trace/trace-send";
import {
	lastErrorId,
	readCrumbs,
	readRequestIds,
	sessionStore,
} from "@/lib/trace/trace-trail";
import { useSession } from "@/lib/use-session";

import { CopyId } from "./copy-id";
import {
	type ReportCategory,
	type ReportDraft,
	readReportDraft,
	saveReportDraft,
} from "./report-draft";

import "../../styles/trace.css";

const CATEGORIES: readonly { label: string; value: ReportCategory }[] = [
	{ label: "The site broke", value: "bug" },
	{ label: "A match or a game server", value: "match" },
	{ label: "A reward did not arrive", value: "reward" },
	{ label: "Signing in or my account", value: "account" },
	{ label: "Something else", value: "other" },
];

/** The page the player was on before this one, from the tab's trail. */
function cameFrom(): string | null {
	const pages = readCrumbs(sessionStore()).filter(
		(crumb) => crumb.type === "nav" && crumb.text !== "/report"
	);
	return pages.at(-1)?.text ?? null;
}

async function sendReport(body: object): Promise<string> {
	const response = await reachRenown(() =>
		fetch(new URL("/api/renown/reports", env.NEXT_PUBLIC_SERVER_URL), {
			body: JSON.stringify(body),
			credentials: "include",
			headers: { "content-type": "application/json" },
			method: "POST",
		})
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
	const { data: session, isPending } = useSession();
	/** Whose draft this is; undefined until the session is known. */
	const owner = isPending ? undefined : (session?.user.id ?? null);
	const shownFor = useRef<string | null | undefined>(undefined);
	/** Words typed before the session was known. */
	const early = useRef<ReportDraft | null>(null);
	const firstCategory: ReportCategory =
		matchId && !givenErrorId ? "match" : "bug";
	const [category, setCategory] = useState<ReportCategory>(firstCategory);
	const [text, setText] = useState("");
	const [errorId, setErrorId] = useState(givenErrorId);
	const [from, setFrom] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	const [reportId, setReportId] = useState<string | null>(null);
	/** The draft's own id, made with its first words. */
	const draftId = useRef<string | null>(null);

	useEffect(() => {
		if (owner === undefined) {
			return;
		}
		const typed = early.current;
		early.current = null;
		const same = shownFor.current === owner;
		shownFor.current = owner;
		if (typed) {
			saveReportDraft(owner, typed);
		} else if (!same) {
			const draft = readReportDraft(owner);
			draftId.current = draft?.id ?? null;
			setCategory(draft?.category ?? firstCategory);
			setText(draft?.text ?? "");
		}
	}, [owner, firstCategory]);

	useEffect(() => {
		setErrorId((given) => given ?? lastErrorId(sessionStore()));
		setFrom(cameFrom());
	}, []);

	function idOfDraft(): string {
		draftId.current ??= crypto.randomUUID();
		return draftId.current;
	}

	function edit(next: Partial<Omit<ReportDraft, "id">>) {
		const draft = { category, id: idOfDraft(), text, ...next };
		setCategory(draft.category);
		setText(draft.text);
		if (owner === undefined) {
			early.current = draft;
		} else {
			saveReportDraft(owner, draft);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		setSending(true);
		setProblem(null);
		const store = sessionStore();
		try {
			const sentAs = await sendReport({
				breadcrumbs: readCrumbs(store),
				build: BUILD_CONTEXT,
				category,
				client: clientContext(),
				...(errorId ? { errorId } : {}),
				id: idOfDraft(),
				...(matchId ? { matchId } : {}),
				requestIds: readRequestIds(store),
				route: (from ?? "/report").slice(0, 300),
				text,
				url: window.location.pathname,
			});
			draftId.current = null;
			early.current = null;
			if (owner !== undefined) {
				saveReportDraft(owner, null);
			}
			setReportId(sentAs);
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
