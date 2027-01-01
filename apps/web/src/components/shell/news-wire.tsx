"use client";

// The status strip's wire (shell.css): one line of news after another, built
// only from what the API reports, plus Team Fortress's birthday, the
// enlistment call before the servers open, and the offline note.

import {
	findMapById,
	type PlaylistState,
	type PortalSnapshot,
	SERVERS_CLOSED,
	tfBirthdayParty,
} from "@renown/game-data";

import { type EnlistmentState, recruitNumber } from "../enlistment";
import { formatSavedAt } from "../offline";
import { formatLocalStart, useClockValue } from "../playlist-data";
import { recruitsLine } from "../portal/enlist-action";
import { formatDuration } from "../portal/shared";

/** Whether the party is on, and its wire line. */
export interface TfBirthdayWire {
	line: string | null;
	on: boolean;
}

/** Team Fortress's birthday, 23 to 25 August: bunting under the scene and a
 * line on the wire. Outside production, ?party=tf-birthday previews it. */
export function tfBirthdayOn(
	now: number | null,
	hydrated: boolean
): TfBirthdayWire {
	const party = now === null ? null : tfBirthdayParty(new Date(now));
	const on =
		Boolean(party?.active) ||
		(hydrated &&
			process.env.NODE_ENV !== "production" &&
			new URLSearchParams(window.location.search).get("party") ===
				"tf-birthday");
	return { line: party ? tfBirthdayWireLine(party) : null, on };
}

/** The party as the clock has it: whoever asks is drawn again when it starts
 * or ends, not on every tick. `serverNow` is when the server drew the page. */
export function useTfBirthday(
	hydrated: boolean,
	serverNow: number | null = null
): TfBirthdayWire {
	const on = useClockValue((now) => tfBirthdayOn(now, hydrated).on, serverNow);
	const line = useClockValue(
		(now) => tfBirthdayOn(now, hydrated).line,
		serverNow
	);
	return { line, on: on ?? false };
}

/** The wire's line for the party: which game is how old, and until when. */
export function tfBirthdayWireLine(
	party: Pick<ReturnType<typeof tfBirthdayParty>, "ages" | "lastDay">
): string {
	return `Team Fortress's birthday. ${party.ages.line} Party hats on every server until ${party.lastDay}`;
}

/** When a playlist changes, in words that suit one name and many ("Raid",
 * "Missions", "Defend the Fort"). */
export function rotationLine(label: string, time: string): string {
	return `Next ${label} rotation: ${time}`;
}

/** One line of news, built only from what the API reports. */
function wireItems(
	snapshot: PortalSnapshot,
	playlists: readonly PlaylistState[],
	zone: string
): readonly string[] {
	const lines: string[] = [];
	const mercs = snapshot.activity.reduce(
		(total, server) => total + Math.max(0, server.players),
		0
	);
	if (mercs > 0) {
		lines.push(`${mercs} merc${mercs === 1 ? "" : "s"} in the field`);
	}
	for (const server of snapshot.activity.slice(0, 3)) {
		if (server.players > 0) {
			const map = findMapById(server.mapId)?.label;
			lines.push(
				`${server.players} of ${server.maxPlayers} playing${map ? ` on ${map}` : ""}`
			);
		}
	}
	if (snapshot.featuredEvent.multiplier > 1) {
		lines.push(
			`${snapshot.featuredEvent.label}: ${snapshot.featuredEvent.multiplier}x XP`
		);
	}
	for (const state of playlists) {
		lines.push(
			rotationLine(
				state.playlist.label,
				formatLocalStart(state.current.endsAt, zone)
			)
		);
	}
	for (const run of snapshot.recentRuns
		.filter((entry) => entry.completed)
		.slice(0, 3)) {
		lines.push(
			`${run.displayName} cleared ${findMapById(run.mapId)?.label ?? run.mission} in ${formatDuration(run.durationSeconds)}`
		);
	}
	return lines;
}

interface WireLinesInput {
	birthday: TfBirthdayWire;
	/** When the data on screen came from the API, for the offline note. */
	dataAt: number | null;
	gate: EnlistmentState;
	online: boolean;
	playlists: readonly PlaylistState[];
	snapshot: PortalSnapshot;
	/** The time zone its times are shown in. */
	zone: string;
}

/** Every line the wire runs, in order. */
export function portalWireLines({
	birthday,
	dataAt,
	gate,
	online,
	playlists,
	snapshot,
	zone,
}: WireLinesInput): readonly string[] {
	const recruits = recruitsLine(gate.recruits);
	const board = [
		...(birthday.on && birthday.line !== null ? [birthday.line] : []),
		...(gate.status === "ready" && !gate.open
			? [
					gate.me
						? `${SERVERS_CLOSED}. You are recruit ${recruitNumber(gate.me.number)}`
						: `${SERVERS_CLOSED}. Sign in to enlist`,
					...(recruits ? [recruits] : []),
				]
			: []),
		...wireItems(snapshot, playlists, zone),
	];
	if (online) {
		return board;
	}
	return [
		dataAt
			? `Offline. Showing what was saved ${formatSavedAt(dataAt, zone)}`
			: "Offline. Nothing saved on this device yet",
		...board,
	];
}

/** The strip itself: the lines twice over, so the loop has no gap. New lines
 * are a new list: kept, the old ones would leap sideways along the strip as
 * others come in before them, which counts as the page moving (#319). */
export function NewsWire({
	hydrated,
	lines,
}: {
	hydrated: boolean;
	lines: readonly string[];
}) {
	const issue = lines.join("\n");
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot hold the scrolling wire
		<div aria-label="News from the field" className="rn-wire" role="group">
			<div className="rn-wire__window">
				{hydrated ? (
					<div className="rn-wire__track">
						<ul key={issue}>
							{lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
						<ul aria-hidden="true" key={`${issue}\n`}>
							{lines.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					</div>
				) : null}
			</div>
		</div>
	);
}
