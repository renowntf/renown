import { env } from "@renown/env/server";
import type { FleetUsage } from "@renown/game-data";
import { Clock, Effect } from "effect";

import type { LiveServer } from "./alchemy-fleet-reports";
import { AzureFleet, type FleetReport } from "./azure-fleet";
import { AzureMachine, type AzureSettings } from "./azure-machine";

// The Azure machine as a provider of the fleet (fleet.ts): it reads the
// settings, keeps the time and logs. What the machine does is decided in
// azure-fleet.ts.

/** `/subscriptions/<id>/resourceGroups/<name>/providers/.../<name>`. */
const VM_ID =
	/^\/subscriptions\/[\w-]+\/resourceGroups\/[\w().-]+\/providers\/Microsoft\.Compute\/virtualMachines\/[\w.-]+$/i;
/** A tenant id or domain: it goes into the sign-in address. */
const TENANT = /^[\w.-]+$/;

type Settings = AzureSettings & {
	/** The settings that are not there or not usable, by name. */
	missing: readonly string[];
	serverId: string;
};

function readSettings(): Settings {
	const clientId = env.AZURE_CLIENT_ID ?? "";
	const clientSecret = env.AZURE_CLIENT_SECRET ?? "";
	const tenantId = env.AZURE_TENANT_ID ?? "";
	const serverId = env.RENOWN_AZURE_SERVER ?? "";
	const vm = env.RENOWN_AZURE_VM ?? "";
	const missing = [
		...(clientId ? [] : ["AZURE_CLIENT_ID"]),
		...(clientSecret ? [] : ["AZURE_CLIENT_SECRET"]),
		...(TENANT.test(tenantId) ? [] : ["AZURE_TENANT_ID"]),
		...(serverId ? [] : ["RENOWN_AZURE_SERVER"]),
		...(VM_ID.test(vm) ? [] : ["RENOWN_AZURE_VM"]),
	];
	return { clientId, clientSecret, missing, serverId, tenantId, vm };
}

/**
 * Starts and releases the one Azure machine of `RENOWN_AZURE_VM`. It is built
 * on first use and again when its settings change. With a setting missing it
 * stays off and says so once. `tellStaff` hears of each failed start once.
 */
export function makeAzureProvider<E>(
	fail: (cause: unknown) => E,
	tellStaff: (failedAt: number) => Effect.Effect<void>
) {
	let built: { fleet: AzureFleet | null; key: string } | undefined;
	let toldOf: number | undefined;

	/** The fleet; null, after one warning, while a setting is missing. */
	const fleetLogged = Effect.gen(function* () {
		const { missing, serverId, ...machine } = readSettings();
		const key = JSON.stringify([serverId, machine]);
		if (built?.key === key) {
			return built.fleet;
		}
		const fleet =
			missing.length === 0
				? new AzureFleet(new AzureMachine(machine), serverId)
				: null;
		built = { fleet, key };
		if (!fleet) {
			yield* Effect.logWarning(
				`RENOWN_FLEET is azure, but ${missing.join(", ")} is not set or not usable. No server is started.`
			);
		}
		return fleet;
	});

	/** Runs one step of the fleet, then logs what it noted. */
	const step = <A>(
		fleet: AzureFleet,
		work: (now: number) => Promise<A>
	): Effect.Effect<A, E> =>
		Effect.gen(function* () {
			const now = yield* Clock.currentTimeMillis;
			const answer = yield* Effect.tryPromise({
				catch: fail,
				try: () => work(now),
			});
			for (const { level, text } of fleet.takeNotes()) {
				yield* level === "info"
					? Effect.logInfo(text)
					: Effect.logWarning(text);
			}
			return answer;
		});

	const look = (live: readonly LiveServer[], start: boolean, cap: number) =>
		Effect.gen(function* () {
			const fleet = yield* fleetLogged;
			if (!fleet) {
				return { etaSeconds: null, state: "off" as const };
			}
			const { asleep, failedAt, woke, ...status } = yield* step(fleet, (now) =>
				fleet.look(live, start, cap, now)
			);
			if (failedAt !== undefined && toldOf !== failedAt) {
				toldOf = failedAt;
				yield* tellStaff(failedAt);
			}
			return {
				...status,
				...(asleep.length > 0 ? { asleep } : {}),
				...(failedAt === undefined ? {} : { failedAt }),
				...(woke ? { woke: true } : {}),
			};
		});

	return {
		idle: (report: FleetReport, stillEmpty: Effect.Effect<boolean>) =>
			Effect.gen(function* () {
				const fleet = yield* fleetLogged;
				if (!fleet) {
					return null;
				}
				const next = yield* step(fleet, (now) => fleet.heartbeat(report, now));
				if (next !== "release") {
					return next === "gone" ? report.serverId : null;
				}
				const released = yield* stillEmpty.pipe(
					Effect.flatMap((empty) =>
						step(fleet, (now) => fleet.release(empty, now))
					),
					Effect.ensuring(Effect.sync(() => fleet.lookedAgain()))
				);
				return released ? report.serverId : null;
			}),
		// One machine serves every playlist, and one group at a time plays on
		// it, so neither the playlist nor the pings choose anything.
		start: (
			_playlistId: unknown,
			live: readonly LiveServer[],
			_members: unknown,
			cap: number
		) => look(live, true, cap),
		status: (_playlistId: unknown, live: readonly LiveServer[], cap: number) =>
			look(live, false, cap),
		usage: () =>
			Effect.gen(function* () {
				const fleet = yield* fleetLogged;
				const usage = fleet
					? yield* step(fleet, (now) => fleet.usage(now))
					: { active: 0, unknown: 0 };
				return {
					...usage,
					byPlaylist: [],
					pooled: fleet ? 1 : 0,
					provider: fleet ? "azure" : "off",
				} satisfies FleetUsage;
			}),
	};
}
