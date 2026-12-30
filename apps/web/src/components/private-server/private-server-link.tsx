"use client";

// The Account page's way to /private. It shows only for a merc who has
// something there: a Renown Pass, a private server, or one they may join.

import Link from "next/link";
import { useEffect, useState } from "react";

import { askPrivateServer } from "./private-server-api";

export function PrivateServerLink() {
	const [shows, setShows] = useState(false);
	useEffect(() => {
		const controller = new AbortController();
		askPrivateServer(undefined, controller.signal).then((result) => {
			if (!controller.signal.aborted && result.ok) {
				const { invited, pass, server } = result.data;
				setShows(Boolean(pass || server || invited.length > 0));
			}
		});
		return () => controller.abort();
	}, []);
	return shows ? (
		<Link className="rn-textlink" href="/private">
			Private server
		</Link>
	) : null;
}
