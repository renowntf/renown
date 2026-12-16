import { describe, expect, test } from "bun:test";

import {
	aotDefines,
	pluginBuildStamp,
	pluginVersion,
	readStampText,
	stampInclude,
} from "./plugin-build-stamp";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const AOT = "b66fdcc484abceb32365dd960d974a9489b7d534";
const NOW = new Date("2026-12-14T01:00:00Z");

describe("plugin build stamp", () => {
	test("git archive's stamp: the commit, and its day as the version", () => {
		const stamp = pluginBuildStamp(`${SHA} 1765584000\n`, AOT, NOW, () => null);
		expect(stamp).toEqual({
			aotCommit: AOT,
			builtDay: "2026-12-14",
			commit: SHA,
			committedAt: 1_765_584_000,
			version: "2025.12.13",
		});
		expect(stampInclude(stamp)).toContain(
			`#define RENOWN_BUILD_COMMIT "${SHA}"`
		);
		expect(stampInclude(stamp)).toContain(
			'#define RENOWN_BUILD_VERSION "2025.12.13"'
		);
		expect(stampInclude(stamp)).toContain(`#define RENOWN_AOT_COMMIT "${AOT}"`);
		expect(stampInclude(stamp)).toContain(
			"#define RENOWN_BUILD_TIME 1765584000"
		);
		expect(pluginVersion(stamp)).toBe("2025.12.13.0123456789");
		expect(stampInclude(stamp)).toContain(
			'#define RENOWN_PLUGIN_VERSION "2025.12.13.0123456789"'
		);
	});

	test("a checkout uses its clean HEAD", () => {
		const head = readStampText(`${SHA} 1765584000`);
		expect(
			pluginBuildStamp("$Format:%H %ct$", AOT, NOW, () => head).commit
		).toBe(SHA);
	});

	test("no stamp and no clean checkout: a local build, versioned by its day", () => {
		const stamp = pluginBuildStamp("$Format:%H %ct$", AOT, NOW, () => null);
		expect(stamp.commit).toBe("");
		expect(stamp.version).toBe("2026.12.14");
		// No per-build version: the plugin keeps RENOWN_VERSION.
		expect(pluginVersion(stamp)).toBe("");
		expect(stampInclude(stamp)).not.toContain("RENOWN_PLUGIN_VERSION");
	});

	test("aot.sp's macros: the pinned commit and its day", () => {
		expect(aotDefines(AOT, new Date("2026-12-12T19:17:16Z"))).toBe(
			`AOT_BUILD_COMMIT="${AOT}"\nAOT_BUILD_DATE="2026-12-12"\n`
		);
		expect(aotDefines(AOT, null)).toBe(`AOT_BUILD_COMMIT="${AOT}"\n`);
	});
});
