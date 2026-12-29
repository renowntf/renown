import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { FundingLine, subscriptionOnSale } from "./funding-line";

describe("the line that says how Renown is paid for", () => {
	test("with no subscription on sale it links nothing", () => {
		const html = renderToStaticMarkup(<FundingLine onSale={new Set()} />);
		expect(html).toContain("Renown is free to play and takes no donations.");
		expect(html).not.toContain("<a");
		expect(html).not.toContain("subscriptions");
	});

	test("with the Pass on sale it names it and links the store", () => {
		const onSale = new Set(["renown-pass"]);
		expect(subscriptionOnSale(onSale)).toBe("Renown Pass");
		const html = renderToStaticMarkup(<FundingLine onSale={onSale} />);
		expect(html).toContain("Renown runs on subscriptions, not donations.");
		expect(html).toContain('href="/mann-co"');
		expect(html).toContain("Get the Renown Pass");
	});

	test("another offer on sale is not a subscription", () => {
		expect(subscriptionOnSale(new Set(["season-pass-0"]))).toBeNull();
	});
});