import { describe, expect, test } from "bun:test";

import { BUILD_ID } from "@/lib/build-id";

import { dynamic, GET } from "./route";

describe("/version.json", () => {
	test("answers this build's id, the one the page carries", async () => {
		const response = GET();
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.build).toBe(BUILD_ID);
	});

	test("says what the build is; a build from a checkout has no commit", async () => {
		expect(await GET().json()).toEqual({
			build: BUILD_ID,
			builtAt: null,
			commit: null,
			url: null,
			version: null,
		});
	});

	test("is never kept: no-cache, and asked of the site on every request", () => {
		expect(GET().headers.get("Cache-Control")).toBe("private, no-cache");
		expect(dynamic).toBe("force-dynamic");
	});
});
