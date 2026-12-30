"use client";

// The hard cap on game servers running at once (GET/POST
// /api/renown/admin/fleet, game-data fleet-cap.ts): what runs now, the cap in
// force, a field to change it, a button that stops new starts, and who changed
// it when.

import { env } from "@renown/env/web";
import type { FleetCapView } from "@renown/game-data";
import {
	FLEET_CAP_MAX,
	fleetCapProblem,
	isPlaylistId,
	playlistById,
} from "@renown/game-data";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { steppedFetch } from "@/lib/second-step";
import { useTimeZone } from "@/lib/time-zone/store";

import { shortWhen } from "./admin-api";
import { LoadFailed, LoadWait, RefreshFailed } from "./admin-wait";
import { type CapDraft, capField } from "./cap-draft";

import "../../styles/enlist.css";
import "../../styles/admin-server-cap.css";

/** Usage is read again this often while the page is open. */
const REFRESH_MS = 15_000;
/** Changes shown under the form, newest first. */
const HISTORY_SHOWN = 5;

const API = () =>
	new URL("/api/renown/admin/fleet", env.NEXT_PUBLIC_SERVER_URL);

function isView(value: unknown): value is FleetCapView {
	const view = value as Partial<FleetCapView> | null;
	return (
		typeof view?.maxActive === "number" &&
		typeof view.set === "boolean" &&
		Array.isArray(view.history)
	);
}

/** A playlist's name; an id this site does not know yet shows as it is. */
function playlistLabel(id: string): string {
	return isPlaylistId(id) ? playlistById(id).label : id;
}

/** The words of an error answer, or a fallback. */
async function errorOf(response: Response, fallback: string): Promise<string> {
	const body = (await response.json().catch(() => null)) as {
		error?: unknown;
	} | null;
	return typeof body?.error === "string" ? body.error : fallback;
}

export function AdminServerCap() {
	const zone = useTimeZone();
	const [view, setView] = useState<FleetCapView | null>(null);
	const [failed, setFailed] = useState(false);
	const [draft, setDraft] = useState<CapDraft | null>(null);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);

	const load = useCallback(async (signal?: AbortSignal) => {
		try {
			const response = await fetch(API(), { credentials: "include", signal });
			const next: unknown = response.ok ? await response.json() : null;
			if (isView(next)) {
				setView(next);
				setFailed(false);
				return;
			}
			setFailed(true);
		} catch {
			setFailed(!signal?.aborted);
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		const timer = setInterval(() => {
			void load(controller.signal);
		}, REFRESH_MS);
		return () => {
			clearInterval(timer);
			controller.abort();
		};
	}, [load]);

	/** `from` is the cap the change was made from; a stop has none. */
	async function save(maxActive: number, from?: number) {
		const problem = fleetCapProblem(maxActive);
		if (problem) {
			setMessage(problem);
			return;
		}
		setSaving(true);
		try {
			const response = await steppedFetch(API(), {
				body: JSON.stringify({ from, maxActive }),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			});
			if (!response.ok) {
				setMessage(await errorOf(response, "The server refused the cap"));
				if (response.status === 409) {
					// Another admin changed it: the field shows the cap set now.
					await load();
					setDraft(null);
				}
				return;
			}
			const next: unknown = await response.json();
			if (isView(next)) {
				setView(next);
				setDraft(null);
			}
			setMessage(
				maxActive === 0
					? "Saved. No new server starts. Running ones sleep when empty."
					: `Saved. At most ${maxActive} servers run at once from now on.`
			);
		} catch {
			setMessage("Could not reach the server. Nothing changed.");
		} finally {
			setSaving(false);
		}
	}

	if (!view) {
		return failed ? <LoadFailed onRetry={() => void load()} /> : <LoadWait />;
	}
	const { usage } = view;
	const running = usage?.active ?? null;
	const field = capField(draft, view.maxActive);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		save(field.typed.trim() ? Number(field.typed) : Number.NaN, field.from);
	}

	return (
		<section
			className="rn-panel admin-section admin-cap"
			aria-labelledby="admin-cap-title"
		>
			<div className="admin-section__heading">
				<div>
					<h2 id="admin-cap-title">Server cap</h2>
				</div>
				{view.atCap ? (
					<span className="admin-cap__flag">
						Cap reached: no new servers start
					</span>
				) : (
					<span>
						{running === null ? "?" : running} of {view.maxActive} running
					</span>
				)}
			</div>
			{failed ? <RefreshFailed onRetry={() => void load()} /> : null}
			<p className="admin-section__note">
				The most game servers the queue keeps running at once, across every
				playlist. At the cap players keep their place in line and no new server
				starts. Lowering it stops no running server: each one sleeps by itself
				when empty.
				{view.set ? "" : " Not set yet, so the default applies."}
			</p>
			{usage?.provider === "off" ? (
				<p className="admin-section__note">
					On-demand servers are off on this deployment (RENOWN_FLEET), so
					nothing starts either way. The cap holds once they are turned on.
				</p>
			) : null}
			{usage === null ? (
				<p className="admin-section__note">
					The server host did not answer, so what runs now is unknown. The cap
					still holds.
				</p>
			) : null}

			<ul className="admin-enlist">
				<li>
					<b>{running === null ? "?" : running}</b>Running now
				</li>
				<li>
					<b>{view.maxActive}</b>Cap
				</li>
				{usage
					? usage.byPlaylist.map((entry) => (
							<li key={entry.playlistId}>
								<b>
									{entry.active}/{entry.pooled}
								</b>
								{playlistLabel(entry.playlistId)}
							</li>
						))
					: null}
				{usage && usage.unknown > 0 ? (
					<li>
						<b>{usage.unknown}</b>Not answering
					</li>
				) : null}
			</ul>

			<form className="admin-cap__form" onSubmit={submit}>
				<label htmlFor="admin-cap-input">
					Most servers at once
					<input
						id="admin-cap-input"
						inputMode="numeric"
						max={FLEET_CAP_MAX}
						min={0}
						onChange={(event) =>
							setDraft({ ...field, typed: event.target.value })
						}
						step={1}
						type="number"
						value={field.typed}
					/>
				</label>
				<button className="rn-btn rn-btn--go" disabled={saving} type="submit">
					Set cap
				</button>
				<button
					className="rn-btn"
					disabled={saving || view.maxActive === 0}
					onClick={() => save(0)}
					type="button"
				>
					Stop new servers
				</button>
				<p aria-live="polite" className="admin-cap__message" role="status">
					{message}
				</p>
			</form>

			{view.history.length > 0 ? (
				<ol className="admin-cap__history">
					{view.history.slice(0, HISTORY_SHOWN).map((change) => (
						<li key={`${change.at}-${change.new}`}>
							<time dateTime={change.at}>{shortWhen(change.at, zone)}</time>
							<span>{change.by.name || change.by.id}</span>
							<b>
								{change.old} to {change.new}
							</b>
						</li>
					))}
				</ol>
			) : null}
		</section>
	);
}
