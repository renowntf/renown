"use client";

// The lower half of the Matchmaking settings dialog, as on TF2's panel: the
// ping limit, its slider from 25 to 350 with tick marks, and every region
// with the player's live ping. A region's bar is as long as its ping; inside
// the limit it is coloured from green to amber, outside it is grey and dim.

import {
	clampPingLimit,
	effectivePingLimit,
	PING_LIMIT_MAX,
	PING_LIMIT_MIN,
	PING_LIMIT_TICKS,
} from "@renown/game-data";
import type { CSSProperties } from "react";

import { type RegionReading, useRegionPings } from "../use-region-ping";

/** Fastest first, as TF2 lists them; regions without a number last. */
function byPing(rows: readonly RegionReading[]): RegionReading[] {
	return rows.toSorted(
		(a, b) =>
			(a.reading.ms ?? Number.POSITIVE_INFINITY) -
			(b.reading.ms ?? Number.POSITIVE_INFINITY)
	);
}

function rowWords(row: RegionReading): string {
	if (row.reading.ms !== null) {
		return `${row.reading.ms} ms`;
	}
	return row.reading.failed ? "no answer" : "pinging";
}

export function PingLimitRegions({
	limit,
	onLimit,
}: {
	/** The custom limit, or null when it is off (the default counts). */
	limit: number | null;
	/** Moves the custom limit; missing while it is off. */
	onLimit?: (limit: number) => void;
}) {
	const rows = byPing(useRegionPings());
	const shown = effectivePingLimit(limit);
	const inside = rows.filter(
		(row) => row.reading.ms !== null && row.reading.ms <= shown
	);
	return (
		<div className={`mm-limit ${onLimit ? "" : "is-off"}`}>
			<p className="mm-limit__value" id="mm-limit-label">
				Ping limit: <b>{shown}</b>
				{limit === null ? <small> (Renown's default)</small> : null}
			</p>
			<div className="mm-slider">
				<input
					aria-labelledby="mm-limit-label"
					aria-valuetext={`${shown} ms`}
					disabled={!onLimit}
					max={PING_LIMIT_MAX}
					min={PING_LIMIT_MIN}
					onChange={(event) =>
						onLimit?.(clampPingLimit(Number(event.currentTarget.value)))
					}
					step={1}
					type="range"
					value={shown}
				/>
				<div aria-hidden="true" className="mm-slider__ticks">
					{PING_LIMIT_TICKS.map((tick) => (
						<i key={tick} />
					))}
				</div>
				<div aria-hidden="true" className="mm-slider__ends">
					<span>{PING_LIMIT_MIN}</span>
					<span>{PING_LIMIT_MAX}</span>
				</div>
			</div>
			<p className="sr-only" role="status">
				{inside.length === 0
					? "No region is inside this ping limit."
					: `Inside this ping limit: ${inside
							.map((row) => `${row.region.label} ${row.reading.ms} ms`)
							.join(", ")}.`}
			</p>
			<ul aria-hidden="true" className="mm-regions">
				{rows.map((row) => {
					const ms = row.reading.ms;
					const within = ms !== null && ms <= shown;
					return (
						<li
							className={within ? "is-in" : "is-out"}
							key={row.region.id}
							style={
								{
									"--mm-bar":
										ms === null ? 0 : Math.min(1, ms / PING_LIMIT_MAX),
									"--mm-heat": ms === null ? 0 : Math.min(1, ms / shown),
								} as CSSProperties
							}
						>
							<span>
								{row.region.label} ({rowWords(row)})
							</span>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
