import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as EnlistmentModule from "./enlistment";
import type { GateAnswer } from "./parse-play-seed";
import { PlaySeedProvider } from "./play-seed";

// The first HTML knows whether play is open, so the order sheet does not
// change its size when the browser's own answer comes in.

let useEnlistment: typeof EnlistmentModule.useEnlistment;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ useEnlistment } = await import("./enlistment"));
}, 30_000);

function Gate() {
	const gate = useEnlistment(null, false);
	return <i>{`${gate.status} ${gate.open} ${gate.recruits}`}</i>;
}

function firstDraw(gate: GateAnswer | null) {
	return renderToStaticMarkup(
		<PlaySeedProvider seed={{ gate, servers: null }}>
			<Gate />
		</PlaySeedProvider>
	);
}

describe("the play gate before the browser has asked", () => {
	test("is what the server read", () => {
		expect(firstDraw({ open: true, recruits: 82 })).toContain(
			"loading true 82"
		);
		expect(firstDraw({ open: false, recruits: 82 })).toContain(
			"loading false 82"
		);
	});

	test("stays shut with no answer", () => {
		expect(firstDraw(null)).toContain("loading false null");
		expect(renderToStaticMarkup(<Gate />)).toContain("loading false null");
	});
});
