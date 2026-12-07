import { describe, expect, test } from "bun:test";

import { BUILD_ID } from "@/lib/build-id";

import { dynamic, GET } from "./route";

describe("/sw.js", () => {
	test("is the worker of this build, the id /version.json answers", async () => {
		const response = GET();
		expect(response.headers.get("Content-Type")).toContain("text/javascript");
		const script = await response.text();
		expect(script).toContain(
			`self.RENOWN_BUILD = ${JSON.stringify(BUILD_ID)};`
		);
		expect(script).toContain(`/sw/worker.js?v=${BUILD_ID}`);
	});

	test("is never kept, so the browser finds a deploy's worker at once", () => {
		expect(GET().headers.get("Cache-Control")).toBe("private, no-cache");
		expect(dynamic).toBe("force-dynamic");
	});
});
