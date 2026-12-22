"use client";

// One playlist window on the admin rotation page (admin-rotations.tsx): its
// dates, modifiers and missions in the order game servers load them, and
// for the running and coming windows the moves staff make on them. The
// mission picker for Swap and Add opens in the portal's sheet, a bottom
// drawer on a phone.

import {
	ROTATION_MAX_ENTRIES,
	type RotationEntry,
	type RotationWindow,
} from "@renown/game-data";
import { type ReactNode, useState } from "react";

import { zoneWords } from "@/lib/time-zone/format";
import { useTimeZone } from "@/lib/time-zone/store";
import { formatWhen } from "./admin-api";
import { StaffSheet } from "./staff-sheet";

const DAY_TIME: Intl.DateTimeFormatOptions = {
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	month: "short",
	weekday: "short",
};

/** "Tue 15 Dec, 17:00 to Tue 22 Dec, 17:00", in the reader's time zone. */
export function windowSpan(window: RotationWindow, zone: string): string {
	const [from, to] = [window.startsAt, window.endsAt].map((at) =>
		zoneWords(at, DAY_TIME, zone, "en-GB")
	);
	return `${from} to ${to}`;
}

/** `ids` with the item at `index` moved by `by` places. */
function moved(ids: readonly string[], index: number, by: number): string[] {
	const next = [...ids];
	const [item] = next.splice(index, 1);
	next.splice(index + by, 0, item as string);
	return next;
}

export type SaveWindow = (
	entryIds: readonly string[] | null,
	done: string
) => void;

/** The missions a window may take in place of one of its own, or added. */
function MissionPicker({
	busy,
	ids,
	onClose,
	onPick,
	pool,
	replacing,
}: {
	busy: boolean;
	ids: readonly string[];
	onClose: () => void;
	onPick: (entry: RotationEntry) => void;
	pool: readonly RotationEntry[];
	replacing: RotationEntry | null;
}) {
	const [query, setQuery] = useState("");
	const words = query.trim().toLowerCase();
	const choices = pool.filter(
		(entry) =>
			!ids.includes(entry.id) &&
			(words === "" ||
				`${entry.title} ${entry.subtitle}`.toLowerCase().includes(words))
	);
	return (
		<StaffSheet
			onClose={onClose}
			title={replacing ? `Swap ${replacing.title}` : "Add a mission"}
		>
			<div className="ch-form admin-rotations__find">
				<input
					aria-label="Find a mission or map"
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Find a mission or map"
					type="text"
					value={query}
				/>
			</div>
			{choices.length === 0 ? (
				<p className="admin-chat__empty">
					{words ? "No mission matches." : "Every mission is in this window."}
				</p>
			) : (
				<ul className="admin-rotations__pool" data-testid="rotation-pool">
					{choices.map((entry) => (
						<li key={entry.id}>
							<button
								className="admin-rotations__pick"
								disabled={busy}
								onClick={() => onPick(entry)}
								type="button"
							>
								<b>{entry.title}</b>
								<small>{entry.subtitle}</small>
							</button>
						</li>
					))}
				</ul>
			)}
			<div className="ch-form__row">
				<button className="rn-btn rn-btn--sm" onClick={onClose} type="button">
					Cancel
				</button>
			</div>
		</StaffSheet>
	);
}

function Moves({
	busy,
	entry,
	ids,
	index,
	onSave,
	onSwap,
}: {
	busy: boolean;
	entry: RotationEntry;
	ids: readonly string[];
	index: number;
	onSave: SaveWindow;
	onSwap: () => void;
}) {
	return (
		<div className="admin-rotations__moves">
			<button
				aria-label={`Move ${entry.title} up`}
				className="rn-btn rn-btn--sm"
				disabled={busy || index === 0}
				onClick={() =>
					onSave(moved(ids, index, -1), `${entry.title} moved up.`)
				}
				type="button"
			>
				Up
			</button>
			<button
				aria-label={`Move ${entry.title} down`}
				className="rn-btn rn-btn--sm"
				disabled={busy || index === ids.length - 1}
				onClick={() =>
					onSave(moved(ids, index, 1), `${entry.title} moved down.`)
				}
				type="button"
			>
				Down
			</button>
			<button
				aria-label={`Swap ${entry.title}`}
				className="rn-btn rn-btn--sm"
				disabled={busy}
				onClick={onSwap}
				type="button"
			>
				Swap
			</button>
			{ids.length > 1 ? (
				<button
					aria-label={`Take ${entry.title} out`}
					className="rn-btn rn-btn--sm rn-btn--red"
					disabled={busy}
					onClick={() =>
						onSave(
							ids.filter((id) => id !== entry.id),
							`${entry.title} is out of this window.`
						)
					}
					type="button"
				>
					Take out
				</button>
			) : null}
		</div>
	);
}

export function RotationWindowRow({
	busy,
	onSave,
	pool,
	window,
}: {
	busy: boolean;
	/** Absent for a window that ran: it cannot change. */
	onSave?: SaveWindow;
	pool: readonly RotationEntry[];
	window: RotationWindow;
}) {
	const zone = useTimeZone();
	// The mission being swapped, "add" for a new one, or null.
	const [picking, setPicking] = useState<number | "add" | null>(null);
	const ids = window.entries.map((entry) => entry.id);
	const replacing =
		typeof picking === "number" ? window.entries[picking] : null;
	const save: SaveWindow | undefined = onSave
		? (entryIds, done) => {
				setPicking(null);
				onSave(entryIds, done);
			}
		: undefined;
	let picker: ReactNode = null;
	if (save && picking !== null) {
		picker = (
			<MissionPicker
				busy={busy}
				ids={ids}
				onClose={() => setPicking(null)}
				onPick={(entry) =>
					save(
						replacing
							? ids.map((id) => (id === replacing.id ? entry.id : id))
							: [...ids, entry.id],
						replacing
							? `${entry.title} is in for ${replacing.title}.`
							: `${entry.title} is added.`
					)
				}
				pool={pool}
				replacing={replacing ?? null}
			/>
		);
	}
	return (
		<li
			className="admin-chat__row admin-rotations__window"
			data-testid={`rotation-window-${window.when}`}
			data-when={window.when}
		>
			<p className="admin-chat__meta">
				<b>{windowSpan(window, zone)}</b>
				{window.when === "current" ? (
					<span className="admin-rotations__now">Running now</span>
				) : null}
				{window.edited ? (
					<span className="admin-rotations__pinned">
						Pinned by {window.edited.by}, {formatWhen(window.edited.at, zone)}
					</span>
				) : null}
				{window.modifiers.length > 0 ? (
					<span>{window.modifiers.join(", ")}</span>
				) : null}
			</p>
			{window.source === "schedule" ? (
				<p className="admin-chat__note">
					Ran before the site kept a record, so this is what today&apos;s
					settings pick for it.
				</p>
			) : null}
			<ol className="admin-rotations__entries">
				{window.entries.map((entry, index) => (
					<li key={entry.id}>
						<span className="admin-rotations__num">{index + 1}</span>
						<span className="admin-rotations__entry">
							<b>{entry.title}</b>
							<small>{entry.subtitle}</small>
						</span>
						{save ? (
							<Moves
								busy={busy}
								entry={entry}
								ids={ids}
								index={index}
								onSave={save}
								onSwap={() => setPicking(index)}
							/>
						) : null}
					</li>
				))}
			</ol>
			{save ? (
				<div className="ch-form__row admin-rotations__actions">
					{window.edited ? (
						<button
							className="rn-btn rn-btn--sm"
							disabled={busy}
							onClick={() => save(null, "The window is back on its own picks.")}
							type="button"
						>
							Reset to its own picks
						</button>
					) : (
						<button
							className="rn-btn rn-btn--sm"
							disabled={busy}
							onClick={() =>
								save(
									ids,
									"Pinned: map pool changes no longer move this window."
								)
							}
							type="button"
						>
							Pin as it is
						</button>
					)}
					{ids.length < ROTATION_MAX_ENTRIES ? (
						<button
							className="rn-btn rn-btn--sm rn-btn--blu"
							disabled={busy}
							onClick={() => setPicking("add")}
							type="button"
						>
							Add a mission
						</button>
					) : null}
				</div>
			) : null}
			{picker}
		</li>
	);
}
