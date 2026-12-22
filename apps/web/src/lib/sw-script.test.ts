import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";

import { OFF_FILE, WORKER_FILES, workerScript } from "./sw-script";

const PUBLIC = path.join(import.meta.dir, "../../public");

describe("workerScript", () => {
	test("names the build and loads the worker's files with it in their URL", () => {
		const script = workerScript("mx1abc");
		expect(script).toContain('self.RENOWN_BUILD = "mx1abc";');
		expect(script).toContain(
			'importScripts("/sw/stores.js?v=mx1abc", "/sw/routes.js?v=mx1abc", "/sw/answers.js?v=mx1abc", "/sw/push.js?v=mx1abc", "/sw/worker.js?v=mx1abc");'
		);
	});

	test("names the API's address when it is given one", () => {
		expect(workerScript("mx1abc", false, "https://api.example.com")).toContain(
			'self.RENOWN_API = "https://api.example.com";'
		);
		expect(workerScript("mx1abc")).not.toContain("RENOWN_API");
	});

	test("a new build is a new script, so the browser installs the new worker", () => {
		expect(workerScript("a")).not.toBe(workerScript("b"));
	});

	test("the kill switch loads only the worker that removes itself", () => {
		const script = workerScript("mx1abc", true);
		expect(script).toContain('importScripts("/sw/off.js?v=mx1abc");');
		expect(script).not.toContain("worker.js");
	});

	test("a build id cannot break out of its string", () => {
		const script = workerScript('x";self.evil=1;"');
		expect(script).toContain('self.RENOWN_BUILD = "x\\";self.evil=1;\\"";');
		expect(script.split("\n")).toHaveLength(4);
	});

	test("every file it loads is in public/", () => {
		for (const file of [...WORKER_FILES, OFF_FILE]) {
			expect(existsSync(path.join(PUBLIC, file))).toBe(true);
		}
	});
});
