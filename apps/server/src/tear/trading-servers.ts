import { join } from "node:path";

import { fetch, type Subprocess, sleep, spawn } from "bun";

import {
	A_GIVES,
	type accept,
	B_GIVES,
	browserOf,
	type offerOf,
	type Side,
	steamIdOf,
} from "./trading-stage";

// Two API servers as they run live: the whole of src/index.ts with its start,
// its sweep and its port, on the database of this try. RENOWN_TRADING is read
// once, when a server starts, so turning it means starting them again.

const PORTS = [18_787, 18_788] as const;
const START_TRIES = 240;
const START_PAUSE_MS = 500;
const TRADES = "/api/renown/trades";
/** The counter keeps Ready locked for 3 seconds after a change. */
const READY_LOCK_MS = 3200;

/** Which of the two servers a request goes to. */
export type Server = 0 | 1;
export const SERVERS: readonly Server[] = [0, 1];
export type Answer = Awaited<ReturnType<typeof accept>>;

let running: Subprocess[] = [];

async function isUp(port: number): Promise<boolean> {
	for (let tries = 0; tries < START_TRIES; tries += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until it is up.
		await sleep(START_PAUSE_MS);
		const up = await fetch(`http://127.0.0.1:${port}/health`).then(
			({ ok }) => ok,
			() => false
		);
		if (up) {
			return true;
		}
	}
	return false;
}

/** Stops both servers the way a deploy does. */
export async function stopServers(): Promise<void> {
	for (const server of running) {
		server.kill("SIGTERM");
	}
	await Promise.all(running.map((server) => server.exited));
	running = [];
}

/** Starts both servers with this RENOWN_TRADING, after stopping them. */
export async function startServers(
	trading: "off" | "on" | "staff"
): Promise<void> {
	await stopServers();
	running = PORTS.map((port) =>
		// With Node, as `bun run dev` does: Bun would serve the file's app a
		// second time by itself, on the same port.
		spawn(["node", "--import", "tsx", "src/index.ts"], {
			cwd: join(import.meta.dir, "..", ".."),
			env: { ...process.env, PORT: String(port), RENOWN_TRADING: trading },
			stderr: "inherit",
			stdin: "ignore",
			stdout: "ignore",
		})
	);
	const up = await Promise.all(PORTS.map(isUp));
	if (!up.every(Boolean)) {
		throw new Error(`The API did not start with RENOWN_TRADING=${trading}`);
	}
}
process.once("exit", () => {
	for (const server of running) {
		server.kill("SIGKILL");
	}
});

/** One request of a merc's browser to one of the servers. */
export async function ask(
	server: Server,
	[pair, side]: readonly [number, Side],
	path: string,
	body?: unknown
): Promise<Answer> {
	const response = await fetch(`http://127.0.0.1:${PORTS[server]}${path}`, {
		headers: {
			...browserOf(pair, side),
			...(body === undefined ? {} : { "content-type": "application/json" }),
		},
		...(body === undefined
			? {}
			: { body: JSON.stringify(body), method: "POST" }),
	});
	const text = await response.text();
	let data: Record<string, unknown> = {};
	try {
		data = JSON.parse(text) as Record<string, unknown>;
	} catch {
		data = { raw: text.slice(0, 200) };
	}
	return { data, status: response.status };
}

/** The same, and it has to go through. */
export async function go(
	...request: Parameters<typeof ask>
): Promise<Record<string, unknown>> {
	const { data, status } = await ask(...request);
	if (status !== 200) {
		const [, [pair, side], path] = request;
		throw new Error(
			`Pair ${pair} ${side}, ${path}: ${status} ${JSON.stringify(data)}`
		);
	}
	return data;
}

// The counter -------------------------------------------------------------------

interface Counter {
	id: string;
	rev: number;
}
const counterOf = ({ trade }: Record<string, unknown>) => trade as Counter;
const stepOf = ({ id }: Counter, step: string) =>
	`${TRADES}/live/${id}/${step}`;

/** A live trade with both sides filled and both mercs ready. A is on the one
 * server and B on the other. */
export async function atCounter(pair: number): Promise<Counter> {
	const [a, b] = [[pair, "a"] as const, [pair, "b"] as const];
	// The page is open, so both are online.
	await go(0, a, TRADES);
	await go(1, b, TRADES);
	const { id } = counterOf(
		await go(0, a, `${TRADES}/live`, { with: steamIdOf(pair, "b") })
	);
	const at = { id, rev: 0 };
	await go(1, b, stepOf(at, "join"), {});
	await go(0, a, stepOf(at, "items"), { items: A_GIVES });
	await go(1, b, stepOf(at, "items"), { items: B_GIVES });
	await sleep(READY_LOCK_MS);
	const { rev } = counterOf(await go(0, a, `${TRADES}/live/${id}`));
	await go(0, a, stepOf(at, "ready"), { ready: true, rev });
	return counterOf(await go(1, b, stepOf(at, "ready"), { ready: true, rev }));
}

/** One of the two presses Make trade. */
export const makeTrade = (
	server: Server,
	merc: readonly [number, Side],
	at: Counter
) => ask(server, merc, stepOf(at, "confirm"), { rev: at.rev });

export const leaveCounter = (
	server: Server,
	merc: readonly [number, Side],
	at: Counter
) => ask(server, merc, stepOf(at, "leave"), {});

export const sendOffer = (
	server: Server,
	pair: number,
	offer: ReturnType<typeof offerOf>
) => ask(server, [pair, "a"], `${TRADES}/offers`, offer);
