"use client";

// Live ping, the way TF2's server browser shows it: signal bars and a number
// in milliseconds. The one-line version sits by every Join and on the live
// board; the lobby's small ping line and the Matchmaking settings dialog
// (matchmaking-settings.tsx) show the regions.

import {
	isServerLocationId,
	PING_GRADE_BARS,
	PING_GRADE_LABELS,
	type PingGrade,
	pingGrade,
	probeUrlFor,
	SERVER_LOCATIONS,
} from "@renown/game-data";

import { readingFor, usePings } from "../use-region-ping";

import "../../styles/region-ping.css";

function gradeOf(ms: number | null): PingGrade | null {
	return ms === null ? null : pingGrade(ms);
}

/** Four bars, lit by how the ping feels. Decoration: the number says it. */
export function PingBars({ ms }: { ms: number | null }) {
	const grade = gradeOf(ms);
	const lit = grade ? PING_GRADE_BARS[grade] : 0;
	return (
		<span
			aria-hidden="true"
			className={`rp-bars ${grade ? `is-${grade}` : ""}`}
		>
			{[1, 2, 3, 4].map((bar) => (
				<i className={bar <= lit ? "is-lit" : ""} key={bar} />
			))}
		</span>
	);
}

/**
 * One line: the player's live ping to one server. It times the server's own
 * responder when it has one (`pingUrl`); otherwise the metro of its data
 * centre, and then the number reads "about" (game-data ping-sources.ts).
 * Renders nothing when the API did not say where the server runs.
 */
export function ServerPing({
	className = "",
	location,
	pingUrl,
}: {
	className?: string;
	location?: string | null;
	pingUrl?: string | null;
}) {
	const source = probeUrlFor({ location, pingUrl });
	const all = usePings(source ? [source.url] : []);
	if (!source) {
		return null;
	}
	const city = isServerLocationId(location)
		? SERVER_LOCATIONS[location].city
		: null;
	const reading = readingFor(all, source.url);
	const grade = gradeOf(reading.ms);
	let words = reading.failed ? "No answer" : "Pinging";
	if (reading.ms !== null) {
		words = `${source.about ? "about " : ""}${reading.ms} ms`;
	}
	return (
		<span
			className={`rp-line ${grade ? `is-${grade}` : ""} ${className}`}
			data-testid="server-ping"
			title={
				source.about
					? `Ping to the ${city ?? "server's"} metro, close to the server's own`
					: "Ping to the server itself"
			}
		>
			<PingBars ms={reading.ms} />
			<b>{words}</b>
			{city ? <small>{city}</small> : null}
		</span>
	);
}

/** A merc's in-game ping, as the scoreboard reports it. */
export function MercPing({ ms }: { ms: number | null | undefined }) {
	if (typeof ms !== "number") {
		return null;
	}
	const grade = pingGrade(ms);
	return (
		<span
			className={`rp-merc is-${grade}`}
			title={`Ping ${ms} ms, ${PING_GRADE_LABELS[grade]}`}
		>
			<PingBars ms={ms} />
			{ms} ms
		</span>
	);
}
