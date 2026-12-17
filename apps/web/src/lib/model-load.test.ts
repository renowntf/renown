import { describe, expect, test } from "bun:test";

import {
	abortableWait,
	failureLine,
	filePath,
	isModelLoadError,
	loadModelFile,
	MODEL_RETRY_MS,
	MODEL_TRIES,
	type ModelFailure,
	type ModelLoadOptions,
	retryWait,
} from "./model-load";

// The 3D stages' model downloads (model-load.ts): a download that fails is
// tried again after a growing wait; one that fails every try gives up with
// the file and the reason; a stage that goes away stops its download unlogged.

const MODEL_URL = "/assets/renown/models/soldier.glb?v=3";
const FILE = "/assets/renown/models/soldier.glb";

/** A downloaded file: its bytes, or a failure, per try. */
type Answer = "ok" | "broken" | number;

/** A fetch that answers each try in turn, and the options to run it with. */
function downloads(answers: Answer[]) {
	const asked: string[] = [];
	const waits: number[] = [];
	const failures: ModelFailure[] = [];
	const fetchFile = ((url: string) => {
		asked.push(url);
		const answer = answers[asked.length - 1] ?? "ok";
		if (answer === "broken") {
			return Promise.reject(new TypeError("Failed to fetch"));
		}
		if (answer === "ok") {
			return Promise.resolve(new Response(new Uint8Array([1, 2, 3])));
		}
		return Promise.resolve(
			new Response("", { status: answer, statusText: "Nope" })
		);
	}) as unknown as typeof fetch;
	const options: ModelLoadOptions = {
		fetchFile,
		random: () => 0.5,
		report: (failure) => failures.push(failure),
		wait: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
	};
	return { asked, failures, options, waits };
}

/** The parser: the bytes' length, as the model. */
const parse = (bytes: ArrayBuffer) => Promise.resolve(bytes.byteLength);

describe("a model download that fails", () => {
	test("the first time is tried again, and the model loads", async () => {
		const run = downloads(["broken", "ok"]);
		expect(await loadModelFile(MODEL_URL, parse, run.options)).toBe(3);
		expect(run.asked).toEqual([MODEL_URL, MODEL_URL]);
		expect(run.waits).toEqual([MODEL_RETRY_MS]);
		expect(run.failures).toEqual([
			{
				attempt: 1,
				file: FILE,
				final: false,
				reason: "TypeError: Failed to fetch",
				tries: MODEL_TRIES,
			},
		]);
	});

	test("on a server error is tried again, waiting longer each time", async () => {
		const run = downloads([503, 500, "ok"]);
		expect(await loadModelFile(MODEL_URL, parse, run.options)).toBe(3);
		expect(run.waits).toEqual([MODEL_RETRY_MS, MODEL_RETRY_MS * 2]);
		expect(run.failures.map((f) => f.reason)).toEqual([
			"HttpError: HTTP 503 Nope",
			"HttpError: HTTP 500 Nope",
		]);
	});

	test("every time gives up with the file and the reason", async () => {
		const run = downloads(["broken", 502, "broken"]);
		const error = await loadModelFile(MODEL_URL, parse, run.options).catch(
			(caught: unknown) => caught
		);
		expect(isModelLoadError(error)).toBe(true);
		if (!isModelLoadError(error)) {
			return;
		}
		expect(error.file).toBe(FILE);
		expect(error.reason).toBe("TypeError: Failed to fetch");
		expect(error.tries).toBe(MODEL_TRIES);
		expect(error.message).toBe(
			`3D model did not load after 3 tries: ${FILE}: TypeError: Failed to fetch`
		);
		expect(run.asked).toHaveLength(MODEL_TRIES);
		expect(run.waits).toHaveLength(MODEL_TRIES - 1);
		expect(run.failures.map((f) => [f.attempt, f.final])).toEqual([
			[1, false],
			[2, false],
			[3, true],
		]);
		expect(run.failures.map(failureLine)).toEqual([
			`3D model download failed (try 1 of 3, trying again): ${FILE}: TypeError: Failed to fetch`,
			`3D model download failed (try 2 of 3, trying again): ${FILE}: HttpError: HTTP 502 Nope`,
			`3D model download failed (try 3 of 3, giving up): ${FILE}: TypeError: Failed to fetch`,
		]);
	});

	test("with a file that is not there is not asked for again", async () => {
		const run = downloads([404, "ok"]);
		const error = await loadModelFile(MODEL_URL, parse, run.options).catch(
			(caught: unknown) => caught
		);
		expect(isModelLoadError(error)).toBe(true);
		expect(run.asked).toHaveLength(1);
		expect(run.failures).toEqual([
			{
				attempt: 1,
				file: FILE,
				final: true,
				reason: "HttpError: HTTP 404 Nope",
				tries: MODEL_TRIES,
			},
		]);
	});

	test("cut short, so it does not parse, is tried again", async () => {
		const run = downloads(["ok", "ok"]);
		let parses = 0;
		const flaky = (bytes: ArrayBuffer) => {
			parses += 1;
			return parses === 1
				? Promise.reject(new Error("Unexpected end of data"))
				: Promise.resolve(bytes.byteLength);
		};
		expect(await loadModelFile(MODEL_URL, flaky, run.options)).toBe(3);
		expect(run.failures.map((f) => f.reason)).toEqual([
			"Unexpected end of data",
		]);
	});
});

describe("a stage that goes away", () => {
	test("stops its download, unlogged and not tried again", async () => {
		const stage = new AbortController();
		const run = downloads([]);
		const fetchFile = ((url: string, init?: RequestInit) => {
			run.asked.push(url);
			stage.abort();
			const error = new Error("The operation was aborted.");
			error.name = "AbortError";
			expect(init?.signal).toBe(stage.signal);
			return Promise.reject(error);
		}) as unknown as typeof fetch;
		const error = await loadModelFile(MODEL_URL, parse, {
			...run.options,
			fetchFile,
			signal: stage.signal,
		}).catch((caught: unknown) => caught);
		expect((error as Error).name).toBe("AbortError");
		expect(isModelLoadError(error)).toBe(false);
		expect(run.asked).toHaveLength(1);
		expect(run.failures).toEqual([]);
	});

	test("while waiting to try again stops the wait, with no more tries", async () => {
		const stage = new AbortController();
		const run = downloads(["broken", "ok"]);
		const error = await loadModelFile(MODEL_URL, parse, {
			...run.options,
			signal: stage.signal,
			// The stage goes while the wait runs.
			wait: (ms, signal) => {
				const waiting = abortableWait(ms, signal);
				stage.abort();
				return waiting;
			},
		}).catch((caught: unknown) => caught);
		expect((error as Error).name).toBe("AbortError");
		expect(run.asked).toHaveLength(1);
		// The one real failure before it is still logged.
		expect(run.failures).toHaveLength(1);
	});

	test("already gone, downloads nothing", async () => {
		const stage = new AbortController();
		stage.abort();
		const run = downloads(["ok"]);
		const error = await loadModelFile(MODEL_URL, parse, {
			...run.options,
			signal: stage.signal,
		}).catch((caught: unknown) => caught);
		expect((error as Error).name).toBe("AbortError");
		expect(run.asked).toEqual([]);
	});
});

describe("nothing is remembered", () => {
	test("a file that failed every try is downloaded afresh next time", async () => {
		const first = downloads(["broken", "broken", "broken"]);
		await loadModelFile(MODEL_URL, parse, first.options).catch(() => undefined);
		const again = downloads(["ok"]);
		expect(await loadModelFile(MODEL_URL, parse, again.options)).toBe(3);
		expect(again.asked).toEqual([MODEL_URL]);
	});
});

describe("retryWait", () => {
	test("doubles each time, up to five seconds", () => {
		const middle = () => 0.5;
		expect(retryWait(1, 600, middle)).toBe(600);
		expect(retryWait(2, 600, middle)).toBe(1200);
		expect(retryWait(3, 600, middle)).toBe(2400);
		expect(retryWait(10, 600, middle)).toBe(5000);
	});

	test("jitters by a quarter either way", () => {
		expect(retryWait(1, 600, () => 0)).toBe(450);
		expect(retryWait(1, 600, () => 1)).toBe(750);
		for (let i = 0; i < 50; i += 1) {
			const wait = retryWait(2);
			expect(wait).toBeGreaterThanOrEqual(900);
			expect(wait).toBeLessThanOrEqual(1500);
		}
	});
});

describe("filePath", () => {
	test("keeps the path, drops host, query and fragment", () => {
		expect(filePath(MODEL_URL)).toBe(FILE);
		expect(filePath("https://cdn.example/models/heavy.glb?token=x#a")).toBe(
			"/models/heavy.glb"
		);
	});
});
