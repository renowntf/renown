import { join } from "node:path";

import { spawn } from "bun";

// The API processes that trading-kill.ts and trading-stop.ts start for one
// request each (trading-api.ts), and kill in the middle of it.

/** API processes at the same time. */
const PROCESSES = 4;
export const ANSWER = "TRY ";

/** Runs the work for each, a few at a time. */
export async function inTurns<T>(
	list: readonly T[],
	work: (one: T, index: number) => Promise<void>
): Promise<void> {
	let next = 0;
	const worker = async () => {
		while (next < list.length) {
			const index = next++;
			await work(list[index] as T, index);
		}
	};
	await Promise.all(Array.from({ length: PROCESSES }, worker));
}

export function startApi(...args: (number | string)[]) {
	return spawn(
		["bun", join(import.meta.dir, "trading-api.ts"), ...args.map(String)],
		{
			env: {
				...process.env,
				TEAR_DATABASE_OF: String(process.pid),
				TEAR_RUN_ID: process.env.TEAR_RUN_ID ?? String(process.pid),
			},
			stderr: "inherit",
			stdin: "pipe",
			stdout: "pipe",
		}
	);
}

export function answersIn(text: string): Record<string, unknown>[] {
	return text
		.split("\n")
		.filter((line) => line.startsWith(ANSWER))
		.map((line) => JSON.parse(line.slice(ANSWER.length)));
}

/** A request that nothing stops. Answers how many writes it made. */
export async function writesOf(job: string, pair: number): Promise<number> {
	const api = startApi(job, pair, 0);
	const [answer] = answersIn(await new Response(api.stdout).text());
	if ((await api.exited) !== 0 || answer?.status !== 200) {
		throw new Error(`${job} did not go through: ${JSON.stringify(answer)}`);
	}
	return Number(answer.writes);
}

/** The same request, killed right before its `nth` write. Answers what is
 * wrong when it was not. */
export async function killedAt(
	job: string,
	pair: number,
	nth: number
): Promise<string[]> {
	const api = startApi(job, pair, nth);
	const [answer] = answersIn(await new Response(api.stdout).text());
	await api.exited;
	return api.signalCode === "SIGKILL"
		? []
		: [`${job} at write ${nth} was not killed: ${JSON.stringify(answer)}`];
}
