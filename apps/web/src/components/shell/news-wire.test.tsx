import { beforeAll, describe, expect, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";

import type { NewsWire as NewsWireType } from "./news-wire";

// The strip's old lines never slide sideways when new ones come in: that
// counted as the page moving, for everything that moved in the same frame.

let NewsWire: typeof NewsWireType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ NewsWire } = await import("./news-wire"));
}, 30_000);

type Drawn = ReactElement<{ children: ReactNode }>;

/** The keys of the two lists on the track. */
function listKeys(lines: string[]) {
	const strip = NewsWire({ hydrated: true, lines }) as Drawn;
	const track = (strip.props.children as Drawn).props.children as Drawn;
	return (track.props.children as Drawn[]).map((list) => list.key);
}

describe("NewsWire", () => {
	test("new lines are a new list, the same lines the same one", () => {
		const before = listKeys(["Boot Camp rotates 12:00"]);
		const after = listKeys(["4 mercs in the field", "Boot Camp rotates 12:00"]);
		expect(listKeys(["Boot Camp rotates 12:00"])).toEqual(before);
		expect(new Set([...before, ...after]).size).toBe(4);
	});
});
