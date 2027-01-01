import { describe, expect, test } from "bun:test";

import {
	downCollections,
	request,
	useRenownRoutes,
} from "./renown-routes-harness";

// The two health checks (routes/status.ts).

useRenownRoutes();

describe("health checks", () => {
	test("both say OK while the database answers", async () => {
		for (const path of ["/health", "/health/ready"]) {
			const answer = await request(path);
			expect(answer.status).toBe(200);
			expect(await answer.json()).toMatchObject({
				ok: true,
				service: "renown-server",
			});
		}
	});

	test("only /health/ready says no when the database is down", async () => {
		downCollections.add("*");
		expect((await request("/health")).status).toBe(200);
		const ready = await request("/health/ready");
		expect(ready.status).toBe(503);
		expect(ready.headers.get("cache-control")).toBe("no-store");
		expect(await ready.json()).toMatchObject({
			error: "The database does not answer",
		});
	});
});
