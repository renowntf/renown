"use client";

// The player's ping to each data centre a Renown server can run in, measured
// live from this browser. A browser cannot send the UDP packets TF2 uses, so
// it times a tiny HTTPS request: the address game-data `probeUrlFor` picks
// (the game host's own responder when the server has one, else a health page
// in the same metro). The first request of a round opens the connection
// (name lookup, TCP and TLS are not ping) and is thrown away; the fastest of
// the next few is one round trip, which is what TF2 calls ping.
//
// Every screen shares one measurer, keyed by address: three boards on one
// page still ping each address once a round. It stops while the tab is hidden.

import {
	probeUrlFor,
	type RegionPingMap,
	reportedPing,
	SERVER_REGIONS,
	type ServerRegion,
} from "@renown/game-data";
import { useEffect, useSyncExternalStore } from "react";

/** A new round this often while something on the page shows a ping. */
const ROUND_EVERY_MS = 15_000;
/** Timed requests per round, after the one that opens the connection. */
const SAMPLES = 3;
/** A data centre slower than this counts as no answer. */
const TIMEOUT_MS = 2500;

export interface PingReading {
	/** The latest round's ping in ms; null before the first answer. */
	ms: number | null;
	/** True when the latest round got no answer at all. */
	failed: boolean;
	/** True while a round is running for this data centre. */
	measuring: boolean;
}

const EMPTY: PingReading = { failed: false, measuring: false, ms: null };

/** Readings by the address timed. */
type Readings = Readonly<Partial<Record<string, PingReading>>>;

let readings: Readings = {};
const listeners = new Set<() => void>();
/** How many mounted boards want each address. */
const wanted = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
let watching = false;

function emit() {
	for (const listener of listeners) {
		listener();
	}
}

function setReading(url: string, next: Partial<PingReading>) {
	readings = { ...readings, [url]: { ...(readings[url] ?? EMPTY), ...next } };
	emit();
}

async function timeOne(url: string): Promise<number | null> {
	const start = performance.now();
	try {
		// no-cors: the answer is unreadable, but it arriving is all a ping needs.
		await fetch(`${url}?renown-ping=${Date.now().toString(36)}`, {
			cache: "no-store",
			credentials: "omit",
			mode: "no-cors",
			referrerPolicy: "no-referrer",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		return performance.now() - start;
	} catch {
		return null;
	}
}

async function measure(url: string) {
	setReading(url, { measuring: true });
	await timeOne(url);
	let best: number | null = null;
	for (let sample = 0; sample < SAMPLES; sample += 1) {
		const ms = await timeOne(url);
		if (ms !== null) {
			best = best === null ? ms : Math.min(best, ms);
		}
	}
	setReading(url, {
		failed: best === null,
		measuring: false,
		// Whole ms within what the API takes: a slow answer (up to TIMEOUT_MS)
		// reads as the top of the range, not as a ping the queue refuses.
		ms: best === null ? (readings[url]?.ms ?? null) : reportedPing(best),
	});
}

async function round() {
	if (running) {
		return;
	}
	running = true;
	try {
		// Data centres in parallel, the samples of one in a row.
		await Promise.all([...wanted.keys()].map((id) => measure(id)));
	} finally {
		running = false;
	}
}

function schedule() {
	if (timer !== null || wanted.size === 0) {
		return;
	}
	timer = setTimeout(() => {
		timer = null;
		if (wanted.size === 0) {
			return;
		}
		if (document.visibilityState === "visible") {
			void round().finally(schedule);
		} else {
			schedule();
		}
	}, ROUND_EVERY_MS);
}

function onVisible() {
	if (document.visibilityState === "visible" && wanted.size > 0) {
		void round();
	}
}

function want(ids: readonly string[]): () => void {
	const fresh = ids.filter((id) => !wanted.has(id));
	for (const id of ids) {
		wanted.set(id, (wanted.get(id) ?? 0) + 1);
	}
	if (!watching) {
		watching = true;
		document.addEventListener("visibilitychange", onVisible);
	}
	if (fresh.length > 0) {
		// A new board should not wait a whole round for its first number.
		void Promise.all(fresh.map((id) => measure(id)));
	}
	schedule();
	return () => {
		for (const id of ids) {
			const left = (wanted.get(id) ?? 1) - 1;
			if (left > 0) {
				wanted.set(id, left);
			} else {
				wanted.delete(id);
			}
		}
		if (wanted.size === 0) {
			watching = false;
			document.removeEventListener("visibilitychange", onVisible);
			if (timer !== null) {
				clearTimeout(timer);
				timer = null;
			}
		}
	};
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const NONE: Readings = {};

/**
 * Live pings to the given addresses. Readings start empty on the server
 * render and fill in after the page loads.
 */
export function usePings(urls: readonly string[]): Readings {
	const key = [...new Set(urls)].sort().join(" ");
	useEffect(() => {
		if (!key) {
			return;
		}
		return want(key.split(" "));
	}, [key]);
	return useSyncExternalStore(
		subscribe,
		() => readings,
		() => NONE
	);
}

/** The address each matchmaking region is pinged through. */
function regionProbe(region: ServerRegion): string {
	return probeUrlFor({ location: region.probe })?.url ?? "";
}

export const REGION_PROBES: readonly string[] = SERVER_REGIONS.map(regionProbe);

export function readingFor(
	all: Readings,
	url: string | null | undefined
): PingReading {
	return (url && all[url]) || EMPTY;
}

export interface RegionReading {
	reading: PingReading;
	region: ServerRegion;
}

/** Every matchmaking region with its live reading, in the site's order. */
export function useRegionPings(on = true): readonly RegionReading[] {
	const all = usePings(on ? REGION_PROBES : []);
	return SERVER_REGIONS.map((region) => ({
		reading: readingFor(all, regionProbe(region)),
		region,
	}));
}

/** The answered region with the lowest ping, or null before any answer. */
export function bestRegionReading(
	rows: readonly RegionReading[]
): RegionReading | null {
	let best: RegionReading | null = null;
	for (const row of rows) {
		if (
			row.reading.ms !== null &&
			(best === null || row.reading.ms < (best.reading.ms ?? Infinity))
		) {
			best = row;
		}
	}
	return best;
}

/** The latest ping to each region, as the API takes it (null: no answer). */
export function regionPingsNow(): RegionPingMap {
	return Object.fromEntries(
		SERVER_REGIONS.map((region) => [
			region.id,
			reportedPing(readingFor(readings, regionProbe(region)).ms),
		])
	);
}
