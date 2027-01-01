import { afterEach, beforeEach, expect, test } from "bun:test";

import { forgetOutgoing, outgoingMessage } from "./outgoing-message";

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
const KEY = "rn-support-draft:ada";

beforeEach(() => {
	const kept = new Map<string, string>();
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			sessionStorage: {
				getItem: (key: string) => kept.get(key) ?? null,
				removeItem: (key: string) => kept.delete(key),
				setItem: (key: string, text: string) => kept.set(key, text),
			},
		},
		writable: true,
	});
});

afterEach(() => {
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

test("the same words after a lost answer and a refresh are the same message", () => {
	const first = outgoingMessage(KEY, null, "Example question");
	// A refresh: the page has no last try of its own.
	expect(outgoingMessage(KEY, null, "Example question")).toEqual(first);
	// Another ticket's composer does not see it.
	expect(outgoingMessage("rn-ticket-draft:7", null, first.text).id).not.toBe(
		first.id
	);
});

test("other words, or the same words once it was sent, are a new message", () => {
	const first = outgoingMessage(KEY, null, "Example question");
	expect(outgoingMessage(KEY, first, "Another question").id).not.toBe(first.id);
	const sent = outgoingMessage(KEY, null, "Thanks");
	forgetOutgoing(KEY);
	expect(outgoingMessage(KEY, null, "Thanks").id).not.toBe(sent.id);
});

test("without a draft key the page's own last try still counts", () => {
	const first = outgoingMessage(undefined, null, "Example answer");
	expect(outgoingMessage(undefined, first, "Example answer")).toBe(first);
});
