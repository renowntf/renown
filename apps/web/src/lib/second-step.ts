// The site's side of "Confirm it's you". The API decides on every call
// (apps/server second-step-guard.ts, packages/auth second-step-gates.ts); here
// a call it refused for a missing step opens the one confirm sheet
// (components/second-step/step-host.tsx) and is sent again once that is done.

import {
	parseSecondStepAsk,
	SECOND_STEP_CODES,
	type SecondStepAsk,
} from "@renown/game-data";

/** Asks for the step; true once it was passed, false when it was closed. */
export type StepPrompt = (ask: SecondStepAsk) => Promise<boolean>;

export interface OpenStep {
	ask: SecondStepAsk;
	settle: (passed: boolean) => void;
}

interface Waiting extends OpenStep {
	key: string;
	promise: Promise<boolean>;
}

/** How often one call may ask before its refusal is shown instead. */
const MOST_ASKS = 2;

let waiting: readonly Waiting[] = [];
const listeners = new Set<() => void>();

function change(next: readonly Waiting[]) {
	waiting = next;
	for (const listener of listeners) {
		listener();
	}
}

/** The step on show, for the host: the oldest that waits. */
export function openStep(): OpenStep | null {
	return waiting[0] ?? null;
}

export function onStepChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Opens the sheet. Calls that ask for the same step at once share it. */
export const askForStep: StepPrompt = (ask) => {
	if (listeners.size === 0) {
		return Promise.resolve(false);
	}
	const key = `${ask.code} ${ask.action ?? ""}`;
	const open = waiting.find((entry) => entry.key === key);
	if (open) {
		return open.promise;
	}
	let settle: OpenStep["settle"] = () => undefined;
	const promise = new Promise<boolean>((resolve) => {
		settle = (passed) => {
			change(waiting.filter((entry) => entry.key !== key));
			resolve(passed);
		};
	});
	change([...waiting, { ask, key, promise, settle }]);
	return promise;
};

/** The auth API takes a POST only with JSON in it, also when there is nothing
 * to tell. */
export function withJson<
	T extends { body?: Record<string, unknown>; method?: string },
>(init: T): T {
	return init.method === "POST" && !init.body ? { ...init, body: {} } : init;
}

/** Heard by the admin gate: a page was refused for a missing step, so the
 * gate reads again who is at the door. */
export const STAFF_STEP_EVENT = "renown:staff-step";

/** Tells the gate when a read was refused for a missing step. */
export function noteRefusedRead(status: number, body: unknown) {
	const ask = parseSecondStepAsk(status, body);
	if (ask && ask.code !== SECOND_STEP_CODES.confirm) {
		window.dispatchEvent(new Event(STAFF_STEP_EVENT));
	}
}

type Fetch = (input: URL, init: RequestInit) => Promise<Response>;

const browserFetch: Fetch = (input, init) => fetch(input, init);

async function askIn(response: Response): Promise<SecondStepAsk | null> {
	if (response.status !== 403) {
		return null;
	}
	const body: unknown = await response
		.clone()
		.json()
		.catch(() => null);
	return parseSecondStepAsk(response.status, body);
}

/**
 * A fetch that asks for the step when the API wants one, then sends the call
 * again. Closing the sheet hands back the refusal, in the API's own words.
 */
export async function steppedFetch(
	input: URL,
	init: RequestInit,
	{
		fetchImpl = browserFetch,
		prompt = askForStep,
	}: { fetchImpl?: Fetch; prompt?: StepPrompt } = {}
): Promise<Response> {
	let response = await fetchImpl(input, init);
	for (let asked = 0; asked < MOST_ASKS; asked += 1) {
		const ask = await askIn(response);
		if (!(ask && (await prompt(ask)))) {
			break;
		}
		response = await fetchImpl(input, init);
	}
	return response;
}
