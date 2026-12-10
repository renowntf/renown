import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import Loader from "./loader";
import type { OrdersWait as OrdersWaitType } from "./portal/contract-rotation-board";
import { SkelBar, SkelFrame, SkelLines } from "./skeleton-bars";

// Every loading state on Renown is the repo's one skeleton in the Renown look:
// bars where the content will be, busy and named for a screen reader, and no
// spinner or "Loading" words on screen.

let OrdersWait: typeof OrdersWaitType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ OrdersWait } = await import("./portal/contract-rotation-board"));
}, 30_000);

const bars = (html: string) => html.match(/data-slot="skeleton"/g)?.length ?? 0;

/** The markup with the screen reader's line taken out: what is drawn. */
const drawn = (html: string) =>
	html.replace(/<span class="sr-only">[^<]*<\/span>/g, "");

const WAIT_WORDS = /Posting|Order \d|Loading/;

describe("SkelBar", () => {
	test("is the shared skeleton in the Renown look, hidden from screen readers", () => {
		const html = renderToStaticMarkup(<SkelBar height={22} width="60%" />);
		expect(html).toContain('data-slot="skeleton"');
		expect(html).toContain("rn-skel");
		expect(html).toContain('aria-hidden="true"');
		expect(html).toContain("width:60%");
		expect(html).toContain("height:22px");
	});

	test("a round bar is a badge", () => {
		expect(renderToStaticMarkup(<SkelBar round />)).toContain("rn-skel--round");
		expect(renderToStaticMarkup(<SkelBar />)).not.toContain("rn-skel--round");
	});
});

describe("SkelFrame and SkelLines", () => {
	test("the frame is busy and tells a screen reader what is on its way", () => {
		const html = renderToStaticMarkup(
			<SkelFrame label="Posting daily orders">
				<SkelBar />
			</SkelFrame>
		);
		expect(html).toContain('aria-busy="true"');
		expect(html).toContain('role="status"');
		expect(html).toContain('<span class="sr-only">Posting daily orders</span>');
	});

	test("lines draw one bar per width", () => {
		const html = renderToStaticMarkup(
			<SkelLines label="Opening the screen" widths={["30%", "100%", "70%"]} />
		);
		expect(bars(html)).toBe(3);
		expect(html).toContain("rn-skel-lines");
		expect(drawn(html)).not.toContain("Opening");
	});
});

describe("loading states", () => {
	test("the sign-in form waits as its own shape, not a spinner", () => {
		const html = renderToStaticMarkup(<Loader />);
		expect(bars(html)).toBe(3);
		expect(html).not.toContain("animate-spin");
		expect(html).toContain("Checking your sign-in");
	});

	test("daily orders wait as three cards of bars, with no words drawn", () => {
		const html = renderToStaticMarkup(<OrdersWait what="daily orders" />);
		expect(html.match(/rot-card--wait/g)).toHaveLength(3);
		expect(bars(html)).toBe(12);
		expect(html).toContain("Posting daily orders");
		expect(drawn(html)).not.toMatch(WAIT_WORDS);
	});
});
