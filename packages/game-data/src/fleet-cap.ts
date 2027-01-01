import type { PlaylistId } from "./playlist-ids";

// The hard cap on game servers the queue keeps running at once, across every
// playlist. Admin sets it on the admin page; the API stops waking servers
// once that many run or start. It never stops a running server: those sleep
// by themselves when they are empty. Shared by the API and the admin page.

/** The cap in force while Admin never set one. */
export const FLEET_CAP_DEFAULT = 10;
/** The highest cap Admin may set. */
export const FLEET_CAP_MAX = 1000;
/** Changes of the cap kept in its history; older ones drop off. */
export const FLEET_CAP_HISTORY_MAX = 50;

export type FleetProviderName = "off" | "simulated" | "alchemy" | "azure";

/** One change of the cap: who, when, from what to what. */
export interface FleetCapChange {
	at: string;
	by: { id: string; name: string };
	new: number;
	old: number;
}

/** What the on-demand servers of one playlist do right now. */
export interface FleetPlaylistUsage {
	/** Servers that run or start now, counted against the cap. */
	active: number;
	playlistId: PlaylistId;
	/** Servers in the playlist's pool, asleep ones included. */
	pooled: number;
}

/** What the on-demand servers do right now, across every playlist. */
export interface FleetUsage {
	/** Servers that run or start now, counted against the cap. */
	active: number;
	byPlaylist: readonly FleetPlaylistUsage[];
	/** Servers in every pool, asleep ones included. */
	pooled: number;
	provider: FleetProviderName;
	/**
	 * Servers the provider did not answer for. They count as running, so a
	 * failed read never lets more start.
	 */
	unknown: number;
}

/** GET and POST /api/renown/admin/fleet. */
export interface FleetCapView {
	/** True when no more servers start until some go back to sleep. */
	atCap: boolean;
	/** Newest first. */
	history: readonly FleetCapChange[];
	/** The cap in force. */
	maxActive: number;
	/** False while Admin never set a cap and the default applies. */
	set: boolean;
	updatedAt: string | null;
	updatedBy: { id: string; name: string } | null;
	/** Null when the provider could not be read. */
	usage: FleetUsage | null;
}

/** A plain reason why a cap cannot be saved, or null when it can. */
export function fleetCapProblem(value: unknown): string | null {
	if (typeof value !== "number" || !Number.isInteger(value)) {
		return "The server cap must be a whole number";
	}
	if (value < 0 || value > FLEET_CAP_MAX) {
		return `The server cap must be between 0 and ${FLEET_CAP_MAX}`;
	}
	return null;
}

/** Whether no more servers may start under this cap. */
export function fleetAtCap(active: number, maxActive: number): boolean {
	return active >= maxActive;
}
