"use client";

// Playlist rotations on the admin page (GET /api/renown/admin/rotations,
// game-data rotation-admin.ts): each playlist's recent windows with their
// dates, the one running and the ones coming. Staff swap, reorder, add, take
// out or pin missions in the running and coming windows; the game servers
// and the Play screen follow the edit. The playlist shown is in the address
// (?playlist=), so Back and Forward step between playlists.

import {
	parseRotationAnswer,
	type RotationAnswer,
	type RotationPlaylist,
	type RotationWindow,
} from "@renown/game-data";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { adminRead, adminWrite } from "./admin-api";
import { RotationWindowRow } from "./admin-rotation-window";

import "../../styles/chat.css";
import "../../styles/chat-admin.css";
import "../../styles/staff-admin.css";
import "../../styles/rotations-admin.css";

const PATH = "/api/renown/admin/rotations";

function WindowList({
	busy,
	onSave,
	playlist,
	windows,
}: {
	busy: boolean;
	onSave?: (
		window: RotationWindow,
		entryIds: readonly string[] | null,
		done: string
	) => void;
	playlist: RotationPlaylist;
	windows: readonly RotationWindow[];
}) {
	return (
		<ul className="admin-chat__list">
			{windows.map((window) => (
				<RotationWindowRow
					busy={busy}
					key={`${playlist.id}@${window.key}`}
					onSave={
						onSave
							? (entryIds, done) => onSave(window, entryIds, done)
							: undefined
					}
					pool={playlist.pool}
					window={window}
				/>
			))}
		</ul>
	);
}

export function AdminRotations() {
	const router = useRouter();
	const pathname = usePathname();
	const chosen = useSearchParams().get("playlist");
	const [answer, setAnswer] = useState<RotationAnswer | null>(null);
	const [failed, setFailed] = useState<string | null>(null);
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);

	const load = useCallback(async (signal?: AbortSignal) => {
		const result = await adminRead(PATH, parseRotationAnswer, signal);
		if ("data" in result) {
			setFailed(null);
			setAnswer(result.data);
		} else if (!signal?.aborted) {
			setFailed(result.error);
		}
		return result;
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		void load(controller.signal);
		return () => controller.abort();
	}, [load]);

	if (!answer) {
		return failed ? (
			<section className="rn-panel admin-section rn-staff__failed">
				<p role="alert">The rotations did not load: {failed}.</p>
				<button
					className="rn-btn rn-btn--sm"
					onClick={() => void load()}
					type="button"
				>
					Try again
				</button>
			</section>
		) : null;
	}

	const playlist =
		answer.playlists.find((entry) => entry.id === chosen) ??
		answer.playlists[0];
	if (!playlist) {
		return (
			<section className="rn-panel admin-section">
				<p className="admin-chat__empty">
					Every playlist is switched off. Switch one on under Season and
					playlists.
				</p>
			</section>
		);
	}

	async function save(
		window: RotationWindow,
		entryIds: readonly string[] | null,
		done: string
	) {
		if (!playlist) {
			return;
		}
		setBusy(true);
		setMessage("");
		const error = await adminWrite(PATH, {
			entryIds,
			key: window.key,
			playlistId: playlist.id,
		});
		if (error) {
			setMessage(error);
		} else {
			const reread = await load();
			setMessage("data" in reread ? done : reread.error);
		}
		setBusy(false);
	}

	const running = playlist.windows.filter(
		(window) => window.when === "current"
	);
	const coming = playlist.windows.filter(
		(window) => window.when === "upcoming"
	);
	// Newest first.
	const ran = playlist.windows
		.filter((window) => window.when === "past")
		.reverse();

	return (
		<section
			className="rn-panel admin-section admin-chat admin-staff admin-rotations"
			data-testid="admin-rotations"
		>
			<nav aria-label="Playlists" className="admin-rotations__tabs">
				{answer.playlists.map((entry) => (
					<button
						aria-pressed={entry.id === playlist.id}
						className="ch-btn"
						data-testid={`rotation-tab-${entry.id}`}
						key={entry.id}
						onClick={() => {
							setMessage("");
							router.push(`${pathname}?playlist=${entry.id}` as Route, {
								scroll: false,
							});
						}}
						type="button"
					>
						{entry.label}
					</button>
				))}
			</nav>
			<div className="admin-section__heading">
				<div>
					<h2>{playlist.label}</h2>
					<p className="admin-section__note">{playlist.cadenceLabel}.</p>
				</div>
				<button
					className="ch-btn"
					disabled={busy}
					onClick={() => void load()}
					type="button"
				>
					Refresh
				</button>
			</div>
			<p className="admin-section__note">
				Game servers load a window&apos;s missions in this order and the Play
				screen lists them. A change pins the window as you leave it; Reset gives
				it back its own picks.
			</p>
			{message ? (
				<p aria-live="polite" className="admin-chat__message" role="status">
					{message}
				</p>
			) : null}

			<h3>Running now</h3>
			<WindowList
				busy={busy}
				onSave={save}
				playlist={playlist}
				windows={running}
			/>
			<h3>Coming up</h3>
			<WindowList
				busy={busy}
				onSave={save}
				playlist={playlist}
				windows={coming}
			/>
			<h3>Earlier</h3>
			<WindowList busy={busy} playlist={playlist} windows={ran} />
		</section>
	);
}
