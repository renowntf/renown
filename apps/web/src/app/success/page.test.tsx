import { beforeAll, describe, expect, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type * as Page from "./page";

// Anybody can open this address with any order number, so the page says no
// more than it knows. A made-up order number only.

let page: typeof Page;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	page = await import("./page");
}, 30_000);

describe("the page after checkout", () => {
	test("shows the order number and never says that it is paid", async () => {
		const drawn = (await page.default({
			searchParams: Promise.resolve({ checkout_id: "made-up-order" }),
		})) as ReactElement<{ children: ReactNode }>;
		// The paper only: the frame around it needs the whole app.
		const html = renderToStaticMarkup(drawn.props.children);
		expect(html).toContain("made-up-order");
		expect(html).toContain("cannot see whether your payment went through");
		expect(html).not.toContain("Paid");
		expect(html).not.toContain("on your Steam account");
	});

	test("is no receipt in the title either", () => {
		expect(JSON.stringify(page.metadata).toLowerCase()).not.toContain(
			"receipt"
		);
	});
});
