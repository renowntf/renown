"use client";

// The builds each game server runs (GET /api/renown/admin/server-builds,
// game-data server-builds.ts): its Renown plugin and AOT builds as its last
// heartbeat reported them, with where it runs, its map and players, and
// whether its plugin matches master. Staff only: the section stays away when
// the answer is missing, as for an account without the admin role.

import { env } from "@renown/env/web";
import { RENOWN_COMMIT_URL, type ServerBuildsView } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import {
	CommitLink,
	ServerBuildList,
} from "@/components/admin/admin-server-build-list";

import "../../styles/admin-server-cap.css";

/** The list is read again this often while the page is open. */
const REFRESH_MS = 15_000;

const API = () =>
	new URL("/api/renown/admin/server-builds", env.NEXT_PUBLIC_SERVER_URL);

function isView(value: unknown): value is ServerBuildsView {
	const view = value as Partial<ServerBuildsView> | null;
	return (
		typeof view === "object" && view !== null && Array.isArray(view.servers)
	);
}

export function AdminServerBuilds() {
	const [view, setView] = useState<ServerBuildsView | null>(null);

	const load = useCallback(async (signal?: AbortSignal) => {
		const response = await fetch(API(), { credentials: "include", signal });
		const next: unknown = response.ok ? await response.json() : null;
		if (isView(next)) {
			setView(next);
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		load(controller.signal).catch(() => undefined);
		const timer = setInterval(() => {
			load(controller.signal).catch(() => undefined);
		}, REFRESH_MS);
		return () => {
			clearInterval(timer);
			controller.abort();
		};
	}, [load]);

	if (!view) {
		return null;
	}

	return (
		<section
			className="rn-panel admin-section admin-builds-panel"
			aria-labelledby="admin-builds-title"
		>
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Game servers</p>
					<h2 id="admin-builds-title">Server builds</h2>
				</div>
				{view.master ? (
					<span>
						Master{" "}
						<CommitLink
							base={RENOWN_COMMIT_URL}
							commit={view.master.commit}
							version={view.master.version}
						/>
					</span>
				) : null}
			</div>
			<p className="admin-section__note">
				The Renown plugin and AOT builds each server reported in its last
				heartbeat. A server matches master when master changed no game code
				since its build.
				{view.master ? "" : " GitHub did not answer, so no build is checked."}
			</p>
			<ServerBuildList view={view} />
		</section>
	);
}
