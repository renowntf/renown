import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { BuildLine } from "./build-line";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("the system menu's build line", () => {
	test("a deployed build: its version, and the build linked to its commit", () => {
		const html = renderToStaticMarkup(
			<BuildLine
				info={{
					build: SHA,
					builtAt: "2026-12-13T03:40:00.000Z",
					commit: SHA,
					url: `https://github.com/renowntf/renown/commit/${SHA}`,
					version: "2026.12.13",
				}}
			/>
		);
		expect(html).toContain("Version 2026.12.13 · Build");
		expect(html).toContain(
			`<a href="https://github.com/renowntf/renown/commit/${SHA}" rel="noopener noreferrer" target="_blank">0123456</a>`
		);
	});

	test("a build from a checkout links nowhere", () => {
		const html = renderToStaticMarkup(
			<BuildLine
				info={{
					build: "mj3k2x9abc12",
					builtAt: null,
					commit: null,
					url: null,
					version: null,
				}}
			/>
		);
		expect(html).toContain("Version dev · Build mj3k2x9");
		expect(html).not.toContain("<a");
	});
});
