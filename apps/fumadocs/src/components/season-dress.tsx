"use client";

import { useEffect } from "react";

import { currentSeason } from "@/lib/season";

/*
 * The inline script in the root layout dresses the page before the first
 * paint. A page that React builds in the browser (a 404) never runs that
 * script, so the same check runs here once the page is up.
 */
export function SeasonDress() {
	useEffect(() => {
		const season = currentSeason(
			new URLSearchParams(window.location.search).get("season-theme")
		);
		if (season) {
			document.documentElement.setAttribute("data-season", season);
		}
	}, []);
	return null;
}
