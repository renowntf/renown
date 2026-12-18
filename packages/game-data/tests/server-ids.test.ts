import { describe, expect, test } from "bun:test";

import { currentServerId, formerServerIds } from "../src/server-ids";

describe("renamed server ids (#222)", () => {
	test("an old Chicago id gives the Singapore id", () => {
		expect(currentServerId("missions-chicago")).toBe("missions-sg");
		expect(currentServerId("expeditions-chicago")).toBe("expeditions-sg");
	});

	test("any other id stays as it is", () => {
		expect(currentServerId("missions-sg")).toBe("missions-sg");
		expect(currentServerId("renown-cluster")).toBe("renown-cluster");
		expect(currentServerId("constructor")).toBe("constructor");
	});

	test("a new id lists its old one, others list none", () => {
		expect(formerServerIds("missions-sg")).toEqual(["missions-chicago"]);
		expect(formerServerIds("renown-cluster")).toEqual([]);
	});
});
