import { isFresh } from "../lib/fresh";
import type { IdleReport } from "./alchemy-fleet-idle";
import type { LiveServer } from "./alchemy-fleet-reports";
import {
	type AzureClient,
	type AzurePower,
	AzureRefusal,
	type AzureState,
} from "./azure-machine";

// One Azure machine with one Renown game server on it, started for players
// who wait and released when it sat empty (#1196). The server can run every
// playlist, so the machine serves them all.
//
// - A start that Azure refuses, or that does not take, is sent again, three
//   times in all. A machine that is up and whose server never reports is not
//   started again: nothing says nobody is on it.
// - When a start failed for good the fleet says so (`failedAt`) and counts as
//   off for a while. The queue then lets its players go (queue-give-up.ts)
//   instead of keeping them waiting for nothing.
// - The machine is released only on a report that came in this moment from a
//   server that reported nobody, without a gap, for RELEASE_AFTER_MS. The
//   caller looks a last time in between (azure-provider.ts). Without a report,
//   or with an old one, people may be on: nothing is stopped.
// - Tags on the machine are followed too (azure-machine.ts): no start while the
//   cost guard keeps it down, no release while an update holds it up.

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** The machine is released once its server was empty for this long. */
export const RELEASE_AFTER_MS = 10 * MINUTE;
/** A start whose server does not report within this long has failed. */
export const START_BUDGET_MS = 10 * MINUTE;
/** How often one start is sent. */
export const START_TRIES = 3;
/** A refused start is sent again after this long. */
export const START_RETRY_MS = 30 * SECOND;
/** After a failed start nothing is started for this long. */
export const FAILED_FOR_MS = 15 * MINUTE;
/** A machine still down this long after its start did not take it. */
const START_SEEN_MS = 90 * SECOND;
/** The guess for the first start. Later ones take as long as the last. */
const FIRST_START_MS = 5 * MINUTE;
/** A read of the machine's state is used for this long. */
const READ_TTL_MS = 5 * SECOND;
/** Azure may say "running" for this long after it took a release. */
const LEAVING_MS = MINUTE;
/** A server that reports this long after its release did not go down. */
const LEAVING_MAX_MS = 10 * MINUTE;
/** A longer gap between two reports says nothing about the time between. */
const REPORT_GAP_MS = 3 * MINUTE;
/** An older report does not show who is on the server now. */
const REPORT_FRESH_MS = MINUTE;
/** The machine stays up while the queue asked for a server this recently. */
const WANTED_MS = MINUTE;
/** The same read error is logged at most this often. */
const LOG_EVERY_MS = 10 * MINUTE;

/** One heartbeat, with the time the game server took it. */
export type FleetReport = IdleReport & { sentAt?: Date };

export type AzureAnswer = {
	/** The server, when its last report is from before it went down. */
	asleep: readonly string[];
	etaSeconds: number | null;
	/** When the start failed that keeps the fleet off now. */
	failedAt?: number;
	state: "busy" | "idle" | "off" | "starting";
	/** True when this call began a start. */
	woke: boolean;
};

export type AzureNote = { level: "info" | "warning"; text: string };

type Wake = {
	/** The machine was down when the start was sent, so its time counts. */
	cold: boolean;
	openedAt: number;
	/** False for a machine that came up, or went quiet, by itself. */
	ours: boolean;
	retryAt: number;
	sentAt: number | null;
	tries: number;
};

const isDown = (power: AzurePower) =>
	power === "deallocated" || power === "stopped";
const isLeaving = (power: AzurePower) =>
	power === "deallocating" || power === "stopping";
const isOn = (power: AzurePower) => power === "running" || power === "starting";

/** What an error says, without anything the request held. */
const reason = (error: unknown) =>
	error instanceof Error ? error.message : "unknown error";

export class AzureFleet {
	readonly #machine: AzureClient;
	readonly #serverId: string;
	#failedAt: number | null = null;
	#notes: AzureNote[] = [];
	#readFailedAt = Number.NEGATIVE_INFINITY;
	#reading: { at: number; state: Promise<AzureState> } | null = null;
	#releasedAt: number | null = null;
	/** True while the last look before a release runs. */
	#releasing = false;
	#seen: { emptySince: number | null; lastAt: number } | null = null;
	#startMs = FIRST_START_MS;
	#wake: Wake | null = null;
	#wantedAt = Number.NEGATIVE_INFINITY;

	constructor(machine: AzureClient, serverId: string) {
		this.#machine = machine;
		this.#serverId = serverId;
	}

	/** What to log since the last time this was asked. */
	takeNotes(): readonly AzureNote[] {
		const notes = this.#notes;
		this.#notes = [];
		return notes;
	}

	/**
	 * What the machine does, and with `start` also asks for it. A start that is
	 * under way is carried on either way. `live` are the servers that report.
	 */
	async look(
		live: readonly LiveServer[],
		start: boolean,
		cap: number,
		now: number
	): Promise<AzureAnswer> {
		if (start) {
			this.#wantedAt = now;
		}
		const reports = live.some(({ serverId }) => serverId === this.#serverId);
		const power = await this.#power(now);
		if (reports && this.#isUp(power, now)) {
			this.#wake = null;
			return { asleep: [], etaSeconds: null, state: "busy", woke: false };
		}
		const asleep = reports ? [this.#serverId] : [];
		if (this.#failedAt !== null) {
			if (isFresh(this.#failedAt, now, FAILED_FOR_MS) || isOn(power)) {
				return this.#off(asleep, this.#failedAt);
			}
			this.#failedAt = null;
		}
		if (this.#wake && !this.#wake.ours && isDown(power)) {
			this.#wake = null;
		}
		let woke = false;
		if (!this.#wake) {
			const silent = isOn(power) && !this.#goingDown(now);
			if (!(silent || (start && cap >= 1))) {
				return {
					asleep,
					etaSeconds: null,
					state: cap < 1 ? "busy" : "idle",
					woke: false,
				};
			}
			woke = !silent;
			this.#wake = {
				cold: false,
				openedAt: now,
				ours: !silent,
				retryAt: now,
				sentAt: silent ? now : null,
				tries: 0,
			};
		}
		const wake = this.#wake;
		await this.#carryOn(wake, power, now);
		const late = now - (wake.sentAt ?? wake.openedAt) >= START_BUDGET_MS;
		const spent = wake.sentAt === null && wake.tries >= START_TRIES;
		if (this.#wake === wake && (late || spent)) {
			this.#wake = null;
			this.#failedAt = now;
			this.#warn(
				"The game server on the Azure machine did not come up. Nothing is started for 15 minutes."
			);
			return this.#off(asleep, now);
		}
		const leftMs = this.#startMs - (now - (wake.sentAt ?? now));
		return {
			asleep,
			etaSeconds: wake.ours ? Math.max(0, Math.ceil(leftMs / SECOND)) : null,
			state: "starting",
			woke,
		};
	}

	/**
	 * Notes a heartbeat. `release`: the server was empty for long enough, and
	 * the caller looks once more and then calls `release`. `gone`: it is on its
	 * way down, so this report offers nobody a place. Otherwise `keep`.
	 */
	async heartbeat(
		report: FleetReport,
		now: number
	): Promise<"gone" | "keep" | "release"> {
		if (report.serverId !== this.#serverId) {
			return "keep";
		}
		this.#cameUp(now);
		const age = now - (report.sentAt?.getTime() ?? now);
		const empty = report.empty && Math.abs(age) < REPORT_FRESH_MS;
		const last = this.#seen;
		const known = last && now - last.lastAt < REPORT_GAP_MS ? last : null;
		const emptySince = empty ? (known?.emptySince ?? now) : null;
		this.#seen = { emptySince, lastAt: now };
		if (this.#releasedAt !== null) {
			const power = await this.#power(now);
			if (
				now - this.#releasedAt < LEAVING_MAX_MS &&
				(this.#goingDown(now) || !isOn(power))
			) {
				return report.empty ? "gone" : "keep";
			}
			// It stayed up after all.
			this.#releasedAt = null;
		}
		if (
			emptySince === null ||
			now - emptySince < RELEASE_AFTER_MS ||
			this.#releasing ||
			this.#isWanted(now)
		) {
			return "keep";
		}
		this.#reading = null;
		const { heldUntil, power } = await this.#read(now);
		if (power !== "running" || heldUntil > now) {
			return "keep";
		}
		this.#releasing = true;
		return "release";
	}

	/**
	 * Releases the machine after the last look, unless that saw somebody
	 * (`stillEmpty` false) or the queue asked for a server meanwhile. True when
	 * it goes down.
	 */
	async release(stillEmpty: boolean, now: number): Promise<boolean> {
		if (!stillEmpty || this.#isWanted(now)) {
			this.#seen = null;
			return false;
		}
		this.#releasedAt = now;
		this.#reading = null;
		this.#seen = null;
		try {
			await this.#machine.deallocate(now);
		} catch (error) {
			this.#warn(`The release failed: ${reason(error)}`);
			if (error instanceof AzureRefusal) {
				this.#releasedAt = null;
				return false;
			}
			// No clear answer: it may go down all the same. If it does not,
			// its next reports offer it again (server-sleep.ts).
		}
		return true;
	}

	/** The last look before a release is over, however it went. */
	lookedAgain(): void {
		this.#releasing = false;
	}

	/** Whether the machine runs, or may: what Azure does not say counts. */
	async usage(now: number): Promise<{ active: number; unknown: number }> {
		const power = await this.#power(now);
		const up = isOn(power) || power === "unknown" || this.#wake !== null;
		return { active: up ? 1 : 0, unknown: power === "unknown" ? 1 : 0 };
	}

	#off(asleep: readonly string[], failedAt: number): AzureAnswer {
		return { asleep, etaSeconds: null, failedAt, state: "off", woke: false };
	}

	#isWanted(now: number): boolean {
		return this.#wake !== null || now - this.#wantedAt < WANTED_MS;
	}

	#goingDown(now: number): boolean {
		return (
			this.#releasing ||
			(this.#releasedAt !== null && now - this.#releasedAt < LEAVING_MS)
		);
	}

	/** Whether the last report of the server is from the run it is in now. */
	#isUp(power: AzurePower, now: number): boolean {
		if (this.#goingDown(now) || (this.#wake?.ours && this.#wake.sentAt)) {
			return false;
		}
		return isOn(power) || (power === "unknown" && this.#releasedAt === null);
	}

	/** A heartbeat ends the start it came from. */
	#cameUp(now: number): void {
		const wake = this.#wake;
		if (wake && wake.sentAt === null) {
			// Still the run that goes down; the start is not sent yet.
			return;
		}
		if (wake?.sentAt) {
			const took = now - wake.sentAt;
			if (wake.cold) {
				this.#startMs = took;
			}
			if (wake.ours) {
				this.#notes.push({
					level: "info",
					text: `The game server reported ${Math.round(took / SECOND)} s after its start, ${Math.round((now - wake.openedAt) / SECOND)} s after the queue asked for it`,
				});
			}
			this.#wake = null;
			this.#releasedAt = null;
			this.#reading = null;
		}
		this.#failedAt = null;
	}

	/** Sends the start of a wake, or sends it again when it did not take. */
	async #carryOn(wake: Wake, power: AzurePower, now: number): Promise<void> {
		if (
			wake.sentAt !== null &&
			isDown(power) &&
			now - wake.sentAt >= START_SEEN_MS
		) {
			wake.sentAt = null;
			this.#warn(`Start ${wake.tries} of ${START_TRIES} did not take`);
		}
		if (
			wake.sentAt !== null ||
			wake.tries >= START_TRIES ||
			now < wake.retryAt ||
			isLeaving(power) ||
			this.#goingDown(now)
		) {
			return;
		}
		if ((await this.#read(now)).guarded) {
			// Asking again changes nothing, so the start fails at once.
			wake.tries = START_TRIES;
			this.#warn("The cost guard keeps the Azure machine down");
			return;
		}
		// Set before the call, so nobody else sends it too.
		wake.tries += 1;
		wake.cold = isDown(power);
		wake.sentAt = now;
		this.#reading = null;
		try {
			await this.#machine.start(now);
		} catch (error) {
			this.#warn(
				`Start ${wake.tries} of ${START_TRIES} failed: ${reason(error)}`
			);
			// Without a clear answer the machine may be coming up: its state
			// tells on the next looks.
			if (error instanceof AzureRefusal) {
				wake.sentAt = null;
				wake.retryAt = now + START_RETRY_MS;
			}
		}
	}

	/** What the machine does. `unknown` when it cannot be read. */
	async #power(now: number): Promise<AzurePower> {
		return (await this.#read(now)).power;
	}

	/** The machine's state and tags, read at most every READ_TTL_MS. */
	#read(now: number): Promise<AzureState> {
		const last = this.#reading;
		if (last && isFresh(last.at, now, READ_TTL_MS)) {
			return last.state;
		}
		const state = this.#machine
			.read(now)
			.catch((error: unknown): AzureState => {
				if (now - this.#readFailedAt >= LOG_EVERY_MS) {
					this.#readFailedAt = now;
					this.#warn(`The Azure machine could not be read: ${reason(error)}`);
				}
				return { guarded: false, heldUntil: 0, power: "unknown" };
			});
		this.#reading = { at: now, state };
		return state;
	}

	#warn(text: string): void {
		this.#notes.push({ level: "warning", text });
	}
}
