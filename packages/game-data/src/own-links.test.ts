import { describe, expect, test } from "bun:test";

import { isOwnHost, linkTargetProps, NEW_TAB, opensNewTab } from "./own-links";

describe("own links stay in the tab", () => {
	test("the site and the manual never open a new tab", () => {
		for (const href of [
			"https://renown.tf",
			"https://renown.tf/play",
			"https://www.renown.tf/pass?x=1#top",
			"https://docs.renown.tf",
			"https://docs.renown.tf/docs/game-modes#missions",
			"http://docs.renown.tf/docs",
			"//docs.renown.tf/docs",
			"https://RENOWN.TF/records",
			"https://api.renown.tf/health",
		]) {
			expect(opensNewTab(href)).toBe(false);
			expect(linkTargetProps(href)).toEqual({});
		}
	});

	test("Titan.TF's sites are ours too", () => {
		for (const href of [
			"https://titan.tf/?utm_source=renown",
			"https://aot.titan.tf/",
			"https://aot.titan.tf/docs/install",
			"https://alchemy.titan.tf/deploy?game=tf2",
		]) {
			expect(opensNewTab(href)).toBe(false);
			expect(linkTargetProps(href)).toEqual({});
		}
	});

	test("paths, hashes and empty links stay in the tab", () => {
		for (const href of [
			"/docs",
			"/play?party=x",
			"#rules",
			"?tab=2",
			"./contracts",
			"",
			null,
			undefined,
		]) {
			expect(opensNewTab(href)).toBe(false);
		}
	});

	test("non-web schemes never get a blank tab", () => {
		expect(opensNewTab("mailto:hello@example.com")).toBe(false);
		expect(opensNewTab("steam://connect/example")).toBe(false);
	});

	test("a staging host given as ours stays in the tab", () => {
		const staging = [
			"https://staging.example.dev",
			"https://docs.example.dev/",
		];
		expect(opensNewTab("https://docs.example.dev/docs", staging)).toBe(false);
		expect(opensNewTab("https://staging.example.dev/play", staging)).toBe(
			false
		);
		expect(opensNewTab("https://other.example.dev/", staging)).toBe(true);
	});

	test("look-alike hosts are not ours", () => {
		expect(isOwnHost("renown.tf.example.com")).toBe(false);
		expect(isOwnHost("notrenown.tf")).toBe(false);
		expect(isOwnHost("nottitan.tf")).toBe(false);
		expect(opensNewTab("https://renown.tf.example.com/")).toBe(true);
	});

	test("third-party sites open a new tab with no opener", () => {
		for (const href of [
			"https://github.com/renowntf/renown",
			"https://discord.gg/example",
			"https://steamcommunity.com/sharedfiles/filedetails/?id=1",
		]) {
			expect(opensNewTab(href)).toBe(true);
			expect(linkTargetProps(href)).toEqual(NEW_TAB);
		}
	});
});
