import { afterEach, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { Glob } from "bun";

import { createPolarClient, POLAR_API_VERSION } from "./polar-client";

// Every request Renown sends to Polar must carry the pinned API version
// (renowntf/renown#176): without it Polar answers with its current version,
// which changes on 11 January 2027. The calls below are the ones the Better
// Auth Polar plugin makes on sign-up, checkout and the customer portal.

const polar = createPolarClient({
	accessToken: "polar-test-token",
	server: "sandbox",
});
const realFetch = globalThis.fetch;
const sent: Request[] = [];

function catchRequests() {
	sent.length = 0;
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		sent.push(new Request(input, init));
		const answer = new Response(JSON.stringify({ detail: "test" }), {
			headers: { "content-type": "application/json" },
			status: 404,
		});
		return Promise.resolve(answer);
	}) as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

async function settle(call: () => Promise<unknown>) {
	try {
		await call();
	} catch {
		// The stand-in answers 404; only the request matters here.
	}
}

test("the pinned version is 2026-10", () => {
	expect(POLAR_API_VERSION).toBe("2026-10");
});

test("every Polar request carries Polar-Version 2026-10", async () => {
	catchRequests();
	await settle(() => polar.customers.create({ email: "a@renown.tf" }));
	await settle(() => polar.customers.list({ email: "a@renown.tf" }));
	await settle(() => polar.checkouts.create({ products: ["test-product"] }));
	await settle(() =>
		polar.customerSessions.create({ externalCustomerId: "test-user" })
	);

	expect(sent).toHaveLength(4);
	for (const request of sent) {
		expect(new URL(request.url).host).toBe("sandbox-api.polar.sh");
		expect(request.headers.get("polar-version")).toBe("2026-10");
		expect(request.headers.get("authorization")).toBe(
			"Bearer polar-test-token"
		);
	}
});

test("a request with a body keeps it after the version is added", async () => {
	catchRequests();
	await settle(() => polar.customers.create({ email: "a@renown.tf" }));

	expect(sent).toHaveLength(1);
	expect(sent[0]?.method).toBe("POST");
	expect(await sent[0]?.json()).toMatchObject({ email: "a@renown.tf" });
});

// A client made anywhere else, or a raw call to Polar, would skip the pin.
const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const SOURCES = ["{apps,packages}/*/src/**/*.{ts,tsx}", "tools/*.ts"];
const OWN_FILES = new Set([
	"packages/auth/src/lib/polar-client.ts",
	"packages/auth/src/lib/polar-client.test.ts",
]);
const DIRECT_POLAR = [/new Polar\(/, /api\.polar\.sh/, /polar-version/i];

function sourceFiles(): string[] {
	return SOURCES.flatMap((pattern) => [
		...new Glob(pattern).scanSync({ cwd: ROOT }),
	]).map((file) => file.split(sep).join("/"));
}

test("no other code makes a Polar client or calls Polar directly", async () => {
	const files = sourceFiles().filter((file) => !OWN_FILES.has(file));
	const texts = await Promise.all(
		files.map((file) => readFile(join(ROOT, file), "utf8"))
	);
	const offenders = files.filter((_, i) =>
		DIRECT_POLAR.some((pattern) => pattern.test(texts[i] ?? ""))
	);

	expect(files.length).toBeGreaterThan(100);
	expect(offenders).toEqual([]);
});
