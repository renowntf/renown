// The CI test server's lock and the machine's free memory, for
// tools/ci-tf2-tests.ts. One run at a time may use the server folder, and a
// TF2 server only starts when the machine has the memory for it.

import { readFile, rm, writeFile } from "node:fs/promises";
import { freemem } from "node:os";
import { join } from "node:path";

import { stopSrcdsIn } from "./srcds-processes";

/** The lock file in the server folder: the holder's pid and what it runs. */
const LOCK_FILE = "CI-LOCK.txt";
const POLL_MS = 30_000;

export class WaitTimeout extends Error {}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/**
 * Stops srcds processes left running from this server folder by a run that
 * was cancelled before it could stop them. Only for a folder that belongs to
 * CI alone, after its lock was found stale.
 */
function stopLeftoverServers(server: string) {
	try {
		stopSrcdsIn(server);
	} catch (error) {
		// The run's own check refuses to start next to a live server.
		console.log(
			`could not stop leftover servers: ${error instanceof Error ? error.message : String(error)}`
		);
	}
}

/**
 * Takes the server's lock, waiting up to waitMs for another run to finish.
 * A lock whose process is gone (a cancelled run) is taken over. Returns the
 * function that gives the lock back.
 */
export async function takeServerLock(
	server: string,
	label: string,
	waitMs: number
): Promise<() => Promise<void>> {
	const path = join(server, LOCK_FILE);
	const deadline = Date.now() + waitMs;
	for (;;) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: polls until the lock is free.
			await writeFile(
				path,
				`${process.pid}\n${label}\n${new Date().toISOString()}\n`,
				{ flag: "wx" }
			);
			return () => rm(path, { force: true });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				throw error;
			}
		}
		const holder = Number.parseInt(
			(await readFile(path, "utf8").catch(() => "")).split("\n")[0] ?? "",
			10
		);
		if (!(Number.isFinite(holder) && alive(holder))) {
			console.log(
				`the server lock of process ${holder || "?"} is stale; taking it over`
			);
			stopLeftoverServers(server);
			await rm(path, { force: true });
			continue;
		}
		if (Date.now() >= deadline) {
			throw new WaitTimeout(
				`${server} is still in use by process ${holder} after ${Math.round(waitMs / 60_000)} min`
			);
		}
		console.log(
			`waiting for the run of process ${holder} to finish with ${server}`
		);
		await sleep(POLL_MS);
	}
}

/** Waits up to waitMs until the machine has minBytes of memory free. */
export async function waitForMemory(minBytes: number, waitMs: number) {
	const deadline = Date.now() + waitMs;
	const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);
	for (;;) {
		const free = freemem();
		if (free >= minBytes) {
			console.log(`${gb(free)} GB memory free (needs ${gb(minBytes)} GB)`);
			return;
		}
		if (Date.now() >= deadline) {
			throw new WaitTimeout(
				`only ${gb(free)} GB memory free after ${Math.round(waitMs / 60_000)} min; a TF2 test server needs ${gb(minBytes)} GB`
			);
		}
		console.log(`${gb(free)} GB memory free, waiting for ${gb(minBytes)} GB`);
		// biome-ignore lint/performance/noAwaitInLoops: polls until the memory is free.
		await sleep(POLL_MS);
	}
}
