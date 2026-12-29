"use client";

// The drawer's Tracked filter, kept in the address (?tracked=1#drawer), so a
// reload, Back and a shared link show the same cards.

import { useCallback, useEffect, useState } from "react";

import { PORTAL_GO_EVENT } from "./store-nav";
import { readTrackedOnly, trackedUrl } from "./tracked-place";

export function useTrackedOnly(): [boolean, (on: boolean) => void] {
	const [on, setOn] = useState(false);
	useEffect(() => {
		function read() {
			setOn(readTrackedOnly(window.location.search));
		}
		read();
		// The portal moves the address first; read it once it has.
		function soon() {
			window.setTimeout(read, 0);
		}
		window.addEventListener("popstate", read);
		window.addEventListener(PORTAL_GO_EVENT, soon);
		return () => {
			window.removeEventListener("popstate", read);
			window.removeEventListener(PORTAL_GO_EVENT, soon);
		};
	}, []);
	const change = useCallback((next: boolean) => {
		setOn(next);
		window.history.replaceState(
			window.history.state,
			"",
			trackedUrl(window.location.href, next)
		);
	}, []);
	return [on, change];
}
