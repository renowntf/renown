"use client";

// The season's holiday dress, mounted once in the layout. It marks <html>
// with the season's theme (data-season="winter"), which the festive rules in
// smissmas.css key on, and in winter it lets it snow.
//
// There is no snow (snowfall.tsx) for visitors who ask for less motion, in low
// performance mode, or once it is turned off with the snowflake next to the
// speaker.

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLowPerf } from "@/lib/low-perf/store";
import { REDUCED_MOTION_QUERY } from "@/lib/reduced-motion";
import { publishSeasonTheme, setSnowOff, useSeasonTheme } from "./season-theme";
import { Snowfall } from "./snowfall";

import "../styles/smissmas.css";

function usePrefersReducedMotion(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => {
		const query = window.matchMedia(REDUCED_MOTION_QUERY);
		setReduced(query.matches);
		const onChange = () => setReduced(query.matches);
		query.addEventListener("change", onChange);
		return () => query.removeEventListener("change", onChange);
	}, []);
	return reduced;
}

/** Mounted once, in the layout. */
export function SeasonalEffects() {
	const { snowOff, theme } = useSeasonTheme();
	const lowPerf = useLowPerf().on;
	const reduced = usePrefersReducedMotion() || lowPerf;

	useEffect(() => {
		const root = document.documentElement;
		root.dataset.season = theme;
		return () => {
			delete root.dataset.season;
		};
	}, [theme]);

	// No snow over the upgrade pick: it is a quick choice in the in-game
	// window, and flakes drifting over the item text only get in the way.
	const quiet = usePathname() === "/pick";

	return theme === "winter" && !snowOff && !reduced && !quiet ? (
		<Snowfall />
	) : null;
}

/**
 * The snowflake next to the speaker: snow on or off, kept on this device.
 * The portal passes the theme its snapshot carries, which is how the API's
 * theme reaches the rest of the site. Shows only while it snows can.
 */
export function SnowToggle({ theme }: { theme?: unknown }) {
	const { snowOff, theme: shown } = useSeasonTheme();
	const lowPerf = useLowPerf().on;
	const reduced = usePrefersReducedMotion() || lowPerf;

	useEffect(() => {
		publishSeasonTheme(theme);
	}, [theme]);

	if (shown !== "winter" || reduced) {
		return null;
	}
	return (
		<button
			aria-label={
				snowOff ? "Snow is off. Let it snow" : "Snow is on. Stop the snow"
			}
			aria-pressed={!snowOff}
			className={`rn-sound xm-snow-toggle ${snowOff ? "is-off" : ""}`}
			data-testid="snow-toggle"
			onClick={() => setSnowOff(!snowOff)}
			title={snowOff ? "Snow off" : "Snow on"}
			type="button"
		>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path
					className="rn-sound__mark"
					d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5M9.2 3.9 12 6.3l2.8-2.4M9.2 20.1 12 17.7l2.8 2.4M3.6 10.4l3.5-1.2-.7-3.6M20.4 13.6l-3.5 1.2.7 3.6M3.6 13.6l3.5 1.2-.7 3.6M20.4 10.4l-3.5-1.2.7-3.6"
				/>
				{snowOff ? (
					<path className="rn-sound__mark xm-snow-toggle__off" d="M4 4l16 16" />
				) : null}
			</svg>
		</button>
	);
}
