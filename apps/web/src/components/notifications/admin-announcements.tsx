"use client";

// The admin's announcements (GET/POST /api/renown/admin/announcements, PATCH
// and DELETE /:id): what is live, scheduled and ended, a form to write one
// with a preview of its card and banner strip, and a button to take one
// down. What is typed stays in the tab until it is posted
// (announcement-draft.ts). The section stays away when the answer is missing:
// an older API, or an account without the admin role.

import { env } from "@renown/env/web";
import type {
	Announcement,
	AnnouncementAudience,
	AnnouncementDraft,
	AnnouncementSeverity,
} from "@renown/game-data";
import {
	ANNOUNCEMENT_AUDIENCES,
	ANNOUNCEMENT_BODY_MAX,
	ANNOUNCEMENT_SEVERITIES,
	announcementDraftProblem,
	announcementIsLive,
	announcementNotification,
	NOTIFICATION_TITLE_MAX,
} from "@renown/game-data";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { steppedFetch } from "@/lib/second-step";
import { fromZoneInput, toZoneInput, zoneName } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";

import { formatWhen } from "../admin/admin-api";
import { useStaff } from "../admin/admin-staff-context";
import { LoadFailed, LoadWait } from "../admin/admin-wait";
import { StaffQuestion } from "../admin/staff-sheet";
import { DateField } from "../date-field";
import { type DropdownOption, TfDropdown } from "../portal/tf-dropdown";
import { AnnouncementStrip, SEVERITY_LABELS } from "./announcement-banner";
import {
	openForm,
	readForms,
	saveForms,
	withEdit,
	withOpenForm,
	withoutForm,
} from "./announcement-draft";
import {
	type AdminAnnouncement,
	formAfterRefusal,
	isStarted,
	parseList,
	requestOf,
} from "./announcement-form";
import { NotificationCardFace } from "./notification-cards";

import "../../styles/notifications-admin.css";

const AUDIENCE_LABELS: Readonly<Record<AnnouncementAudience, string>> = {
	everyone: "Site and game",
	game: "Game servers only",
	site: "Site only",
};

const AUDIENCE_OPTIONS: DropdownOption<AnnouncementAudience>[] =
	ANNOUNCEMENT_AUDIENCES.map((audience) => ({
		label: AUDIENCE_LABELS[audience],
		value: audience,
	}));

const SEVERITY_OPTIONS: DropdownOption<AnnouncementSeverity>[] =
	ANNOUNCEMENT_SEVERITIES.map((severity) => ({
		label: SEVERITY_LABELS[severity],
		value: severity,
	}));

function api(path = ""): URL {
	return new URL(
		`/api/renown/admin/announcements${path}`,
		env.NEXT_PUBLIC_SERVER_URL
	);
}

type Phase = "ended" | "live" | "scheduled";

function phaseOf(announcement: Announcement, now: Date): Phase {
	if (announcementIsLive(announcement, now)) {
		return "live";
	}
	return Date.parse(announcement.startsAt) > now.getTime()
		? "scheduled"
		: "ended";
}

const PHASES: readonly { id: Phase; label: string }[] = [
	{ id: "live", label: "Live" },
	{ id: "scheduled", label: "Scheduled" },
	{ id: "ended", label: "Ended" },
];

/** "22 Dec, 20:00 to 23 Dec, 08:00", or "to taken down" without an end. */
function shownFrom({ endsAt, startsAt }: Announcement, zone: string): string {
	const end = endsAt ? formatWhen(endsAt, zone) : "taken down";
	return `${formatWhen(startsAt, zone)} to ${end}`;
}

export function AdminAnnouncements() {
	const staffId = useStaff()?.id ?? null;
	// Another account on the page starts with its own forms.
	return <Desk key={staffId} staffId={staffId} />;
}

function Desk({ staffId }: Readonly<{ staffId: string | null }>) {
	const zone = useTimeZone();
	const [list, setList] = useState<AdminAnnouncement[] | null>(null);
	const [forms, setForms] = useState(() => readForms(staffId));
	useEffect(() => saveForms(staffId, forms), [staffId, forms]);
	const form = openForm(forms);
	const { draft, editing } = form;
	const [message, setMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// The announcement the sheet asks about before it is taken down.
	const [ending, setEnding] = useState<AdminAnnouncement | null>(null);
	// The list did not come: say so, with a way to ask again.
	const [failed, setFailed] = useState(false);

	/** Reads the list again and answers it; null when it did not come. */
	const load = useCallback(async (signal?: AbortSignal) => {
		try {
			const response = await fetch(api(), {
				cache: "no-store",
				credentials: "include",
				signal,
			});
			const next = response.ok
				? parseList(await response.json().catch(() => null))
				: null;
			if (signal?.aborted) {
				return null;
			}
			setList(next);
			setFailed(next === null);
			return next;
		} catch {
			if (!signal?.aborted) {
				setFailed(true);
			}
			return null;
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		load(controller.signal);
		return () => controller.abort();
	}, [load]);

	if (!list) {
		return failed ? (
			<LoadFailed
				onRetry={() => {
					setFailed(false);
					load();
				}}
			/>
		) : (
			<LoadWait />
		);
	}

	const set = <K extends keyof AnnouncementDraft>(
		key: K,
		value: AnnouncementDraft[K]
	) =>
		setForms((current) => {
			const open = openForm(current);
			return withOpenForm(current, {
				...open,
				draft: { ...open.draft, [key]: value },
			});
		});
	const problem = announcementDraftProblem(draft);
	const now = new Date();
	const preview: Announcement = {
		...draft,
		createdAt: now.toISOString(),
		createdBy: "You",
		id: "preview",
		startsAt: draft.startsAt ?? now.toISOString(),
		title: draft.title.trim() || "Your title here",
	};

	async function send(
		method: "DELETE" | "PATCH" | "POST",
		path: string,
		body?: unknown
	) {
		setBusy(true);
		try {
			const response = await steppedFetch(api(path), {
				body: body === undefined ? undefined : JSON.stringify(body),
				credentials: "include",
				headers:
					body === undefined
						? undefined
						: { "Content-Type": "application/json" },
				method,
			});
			const answer = (await response.json().catch(() => null)) as {
				error?: unknown;
			} | null;
			if (!response.ok) {
				setMessage(
					typeof answer?.error === "string"
						? answer.error
						: "The server refused it."
				);
				// Somebody was first: the list and the form show what is saved.
				const next = response.status === 409 ? await load() : null;
				if (next) {
					setForms((current) =>
						withOpenForm(
							current,
							formAfterRefusal(openForm(current), next, new Date())
						)
					);
				}
				return false;
			}
			await load();
			return true;
		} catch {
			setMessage("No connection to the API.");
			return false;
		} finally {
			setBusy(false);
		}
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const clean: AnnouncementDraft = {
			...draft,
			body: draft.body.trim(),
			link: draft.link?.trim() || null,
			title: draft.title.trim(),
		};
		const found = announcementDraftProblem(clean);
		if (found) {
			setMessage(found);
			return;
		}
		const { body, method, path } = requestOf({ ...form, draft: clean });
		if (await send(method, path, body)) {
			setMessage(editing ? "Saved." : "Posted. It shows from its start time.");
			setForms((current) => withoutForm(current, form));
		}
	}

	async function takeDown(announcement: Announcement) {
		if (await send("DELETE", `/${encodeURIComponent(announcement.id)}`)) {
			setMessage("Taken down.");
			// Its open form goes too: Save would put it live again.
			if (editing?.id === announcement.id) {
				setForms((current) => withoutForm(current, form));
			}
		}
		setEnding(null);
	}

	function edit(announcement: AdminAnnouncement) {
		setForms(withEdit(forms, announcement));
		setMessage(null);
	}

	return (
		<section
			className="rn-panel admin-section na-admin"
			data-testid="admin-announcements"
		>
			<div className="admin-section__heading">
				<div>
					<h2>Announcements</h2>
				</div>
				<span>
					{list.filter((entry) => phaseOf(entry, now) === "live").length} live
				</span>
			</div>

			<div className="na-admin__lists">
				{PHASES.map((phase) => {
					const rows = list.filter((entry) => phaseOf(entry, now) === phase.id);
					return (
						<div
							className="na-admin__group"
							data-phase={phase.id}
							key={phase.id}
						>
							<h3>
								{phase.label} <small>{rows.length}</small>
							</h3>
							{rows.length === 0 ? (
								<p className="na-admin__none">None.</p>
							) : null}
							<ul>
								{rows.map((entry) => (
									<li data-severity={entry.severity} key={entry.id}>
										<span className="na-admin__tag">
											{SEVERITY_LABELS[entry.severity]}
										</span>
										<b>{entry.title}</b>
										<small>
											{shownFrom(entry, zone)} ·{" "}
											{AUDIENCE_LABELS[entry.audience]} · by {entry.createdBy}
										</small>
										{phase.id === "ended" ? null : (
											<span className="na-admin__row-actions">
												<button
													className="rn-btn rn-btn--sm"
													disabled={busy}
													onClick={() => edit(entry)}
													type="button"
												>
													Edit
												</button>
												<button
													className="rn-btn rn-btn--sm rn-btn--red"
													disabled={busy}
													onClick={() => setEnding(entry)}
													type="button"
												>
													Take down
												</button>
											</span>
										)}
									</li>
								))}
							</ul>
						</div>
					);
				})}
			</div>

			<form className="na-admin__form" onSubmit={submit}>
				<h3>{editing ? "Edit announcement" : "New announcement"}</h3>
				{editing && isStarted(forms.fresh) ? (
					<p className="na-admin__none">
						Your new announcement is kept. It is back here after Save or Cancel.
					</p>
				) : null}
				<label>
					Title
					<input
						maxLength={NOTIFICATION_TITLE_MAX}
						onChange={(event) => set("title", event.target.value)}
						placeholder="Smissmas event live on every server"
						value={draft.title}
					/>
				</label>
				<label>
					Text{" "}
					<small>
						{draft.body.length} / {ANNOUNCEMENT_BODY_MAX}
					</small>
					<textarea
						maxLength={ANNOUNCEMENT_BODY_MAX}
						onChange={(event) => set("body", event.target.value)}
						rows={3}
						value={draft.body}
					/>
				</label>
				<label>
					Link (optional, starts with / or https://)
					<input
						onChange={(event) => set("link", event.target.value || null)}
						placeholder="/play"
						value={draft.link ?? ""}
					/>
				</label>
				<div className="na-admin__row">
					<TfDropdown
						label="Severity"
						onChange={(next) => set("severity", next)}
						options={SEVERITY_OPTIONS}
						size="sm"
						value={draft.severity}
					/>
					<TfDropdown
						label="Audience"
						onChange={(next) => set("audience", next)}
						options={AUDIENCE_OPTIONS}
						size="sm"
						value={draft.audience}
					/>
					<DateField
						key={`startsAt-${editing?.id ?? "new"}`}
						label="Starts (empty: now)"
						onChange={(next) => set("startsAt", fromZoneInput(next, zone))}
						time
						value={toZoneInput(draft.startsAt ?? "", zone)}
						zone={zone}
					/>
					<DateField
						key={`endsAt-${editing?.id ?? "new"}`}
						label="Ends (empty: until taken down)"
						onChange={(next) => set("endsAt", fromZoneInput(next, zone))}
						time
						value={toZoneInput(draft.endsAt ?? "", zone)}
						zone={zone}
					/>
				</div>
				<p className="na-admin__none" data-testid="announcement-zone">
					Start and end are in {zoneName(zone)} time.
				</p>

				<section aria-label="Preview" className="na-admin__preview">
					<h3>Preview</h3>
					{draft.audience === "game" ? (
						<p className="na-admin__none">
							Game servers only: the site shows no banner or card.
						</p>
					) : (
						<>
							<div className="nt-banner">
								<AnnouncementStrip announcement={preview} />
							</div>
							<div className="nt-card nt-card--still">
								<NotificationCardFace
									item={announcementNotification(preview, null)}
								/>
							</div>
						</>
					)}
				</section>

				<div className="na-admin__save">
					<p aria-live="polite" role="status">
						{message ?? problem ?? "Ready to post."}
					</p>
					{editing ? (
						<button
							className="rn-btn rn-btn--sm"
							onClick={() => {
								setForms(withoutForm(forms, form));
								setMessage(null);
							}}
							type="button"
						>
							Cancel
						</button>
					) : null}
					<button
						className="rn-btn rn-btn--go"
						disabled={busy || problem !== null}
						type="submit"
					>
						{editing ? "Save" : "Post announcement"}
					</button>
				</div>
			</form>
			{ending ? (
				<StaffQuestion
					act="Take down"
					busy={busy}
					look="red"
					onAct={() => void takeDown(ending)}
					onClose={() => setEnding(null)}
					title={`Take down "${ending.title}"?`}
				>
					<p>It ends now, on the site and on the game servers.</p>
				</StaffQuestion>
			) : null}
		</section>
	);
}
