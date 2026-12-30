import {
	afterAll,
	beforeAll,
	beforeEach,
	expect,
	type Mock,
	spyOn,
	test,
} from "bun:test";

import type { followLink as followLinkType } from "./follow-link";

// A made-up page address only.

const before = Object.getOwnPropertyDescriptor(globalThis, "window");
const went: string[] = [];
let setOpen: Mock<(open: boolean) => void>;
let followLink: typeof followLinkType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const { chatActions } = await import("../chat/use-chat");
	setOpen = spyOn(chatActions, "setOpen").mockImplementation(() => undefined);
	({ followLink } = await import("./follow-link"));
});

beforeEach(() => {
	setOpen.mockClear();
	went.length = 0;
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			location: {
				hash: "",
				origin: "https://renown.example",
				pathname: "/",
				search: "?chat=open",
			},
		},
		writable: true,
	});
});

afterAll(() => {
	setOpen.mockRestore();
	if (before) {
		Object.defineProperty(globalThis, "window", before);
	} else {
		Reflect.deleteProperty(globalThis, "window");
	}
});

test("a mention opens the chat on this page, a second one too", () => {
	followLink("/?chat=open", (path) => went.push(path));
	followLink("/?chat=open", (path) => went.push(path));
	expect(setOpen.mock.calls).toEqual([[true], [true]]);
	expect(went).toEqual([]);
});

test("any other page of the site is still gone to", () => {
	followLink("/records?view=achievements", (path) => went.push(path));
	expect(went).toEqual(["/records?view=achievements"]);
	expect(setOpen).not.toHaveBeenCalled();
});
