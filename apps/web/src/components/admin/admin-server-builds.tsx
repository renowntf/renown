"use client";

// The builds each game server runs (GET /api/renown/admin/server-builds,
// game-data server-builds.ts): its Renown plugin and AOT builds as its last
// heartbeat reported them, with where it runs, its map and players, and
// whether its plugin matches master.

import { env } from "@renown/env/web";
import { RENOWN_COMMIT_URL, type ServerBuildsView } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import {
	CommitLink,
	ServerBuildList,
} from "@/components/admin/admin-server-build-list";
import {
	LoadFailed,
	LoadWait,
	RefreshFailed,
} from "@/components/admin/admin-wait";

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

	const [failed, setFailed] = useState(false);

	const load = useCallback(async (signal?: AbortSignal) => {
		try {
			const response = await fetch(API(), { credentials: "include", signal });
			const next: unknown = response.ok ? await response.json() : null;
			if (isView(next)) {
				setView(next);
			}
			setFailed(!isView(next));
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

	if (!view) {
		return failed ? <LoadFailed onRetry={() => void load()} /> : <LoadWait />;
	}

	return (
		<section
			className="rn-panel admin-section admin-builds-panel"
			aria-labelledby="admin-builds-title"
		>
			<div className="admin-section__heading">
				<div>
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
			{failed ? <RefreshFailed onRetry={() => void load()} /> : null}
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
