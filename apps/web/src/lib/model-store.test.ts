import { describe, expect, test } from "bun:test";

import { isAbort, loadModelFile } from "./model-load";
import { modelStore } from "./model-store";

// The 3D stages' files kept for the page (model-store.ts): one download for
// everyone who asks, stopped only when nobody waits for it any more.

const HEAVY = "/assets/renown/models/heavy.glb";
const SCOUT = "/assets/renown/models/scout.glb";
const SPY = "/assets/renown/models/spy.glb";

/** A store on a server whose downloads are answered by hand. */
function server(most?: number) {
	const asked: string[] = [];
	const stopped: string[] = [];
	const answers: ((size: number | Error) => void)[] = [];
	const download = (url: string, signal: AbortSignal) => {
		asked.push(url);
		signal.addEventListener("abort", () => stopped.push(url));
		return new Promise<ArrayBuffer>((done, fail) => {
			answers.push((size) =>
				typeof size === "number" ? done(new ArrayBuffer(size)) : fail(size)
			);
		});
	};
	const store = modelStore(download, most, 0);
	return {
		answer: (index: number, size: number | Error) => answers[index]?.(size),
		asked,
		stopped,
		store,
	};
}

/** Lets the settled downloads reach the store. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a file of a 3D stage", () => {
	test("asked for twice is downloaded once, also later", async () => {
		const { answer, asked, store } = server();
		const early = store.get(HEAVY);
		const stage = store.get(HEAVY, new AbortController().signal);
		answer(0, 8);
		expect((await early).byteLength).toBe(8);
		expect(await stage).toBe(await early);
		expect(await store.get(HEAVY)).toBe(await early);
		expect(asked).toEqual([HEAVY]);
	});

	test("goes on for the one who still waits", async () => {
		const { answer, stopped, store } = server();
		const first = new AbortController();
		const left = store.get(HEAVY, first.signal).catch(isAbort);
		const stays = store.get(HEAVY, new AbortController().signal);
		first.abort();
		answer(0, 8);
		expect(await left).toBe(true);
		expect((await stays).byteLength).toBe(8);
		expect(stopped).toEqual([]);
	});

	test("stops when nobody waits, and is asked for afresh", async () => {
		const { answer, asked, stopped, store } = server();
		const only = new AbortController();
		const left = store.get(HEAVY, only.signal).catch(isAbort);
		only.abort();
		expect(await left).toBe(true);
		await settle();
		expect(stopped).toEqual([HEAVY]);
		const again = store.get(HEAVY);
		answer(1, 8);
		expect((await again).byteLength).toBe(8);
		expect(asked).toEqual([HEAVY, HEAVY]);
	});

	test("goes on for the stage built again at once", async () => {
		const { answer, asked, stopped, store } = server();
		const old = new AbortController();
		const left = store.get(HEAVY, old.signal).catch(isAbort);
		old.abort();
		const next = store.get(HEAVY, new AbortController().signal);
		expect(await left).toBe(true);
		await settle();
		answer(0, 8);
		expect((await next).byteLength).toBe(8);
		expect(asked).toEqual([HEAVY]);
		expect(stopped).toEqual([]);
	});

	test("that failed is not kept", async () => {
		const { answer, asked, store } = server();
		const failed = store.get(HEAVY).catch((error: Error) => error.message);
		answer(0, new Error("broken"));
		expect(await failed).toBe("broken");
		await settle();
		store.get(HEAVY);
		expect(asked).toEqual([HEAVY, HEAVY]);
	});

	test("unused the longest makes room for a new one", async () => {
		const { answer, asked, store } = server(20);
		for (const [index, url] of [HEAVY, SCOUT].entries()) {
			store.get(url);
			answer(index, 8);
		}
		await settle();
		store.get(HEAVY);
		store.get(SPY);
		answer(2, 8);
		await settle();
		store.get(HEAVY);
		expect(asked).toEqual([HEAVY, SCOUT, SPY]);
		store.get(SCOUT);
		expect(asked).toEqual([HEAVY, SCOUT, SPY, SCOUT]);
	});

	test("that does not parse is downloaded again", async () => {
		const { answer, asked, store } = server();
		let parsed = 0;
		const model = loadModelFile(
			HEAVY,
			(bytes) => {
				parsed += 1;
				return parsed === 1
					? Promise.reject(new Error("cut short"))
					: Promise.resolve(bytes.byteLength);
			},
			{ store, wait: () => Promise.resolve() }
		);
		answer(0, 4);
		await settle();
		answer(1, 8);
		expect(await model).toBe(8);
		expect(asked).toEqual([HEAVY, HEAVY]);
	});
});
