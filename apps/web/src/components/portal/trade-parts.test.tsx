import { beforeAll, describe, expect, test } from "bun:test";
import type { PortalSnapshot } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { SlotTips } from "./slot-tip";
import type {
	TradeCell as TradeCellType,
	timeSince as timeSinceType,
} from "./trade-parts";

let TradeCell: typeof TradeCellType;
let timeSince: typeof timeSinceType;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ TradeCell, timeSince } = await import("./trade-parts"));
});

const snapshot = { tokenTiers: [] } as unknown as PortalSnapshot;
const stack = { count: 2, itemId: "not-a-token" };

function tips(open: string | null): SlotTips {
	return {
		hide: () => undefined,
		sheet: {
			onClosed: () => undefined,
			onOpenChange: () => undefined,
			open: false,
		},
		show: () => undefined,
		tip: open
			? { above: false, id: open, left: 0, offset: 0, sheet: false }
			: null,
	};
}

describe("trade cell info box on a touch screen", () => {
	test("a cell with a box has its own 'i' button beside it, not inside it", () => {
		const markup = renderToStaticMarkup(
			<TradeCell
				onPick={() => undefined}
				snapshot={snapshot}
				stack={stack}
				tip={tips(null)}
			/>
		);
		expect(markup).toStartWith('<span class="tr-slot"><button');
		expect(markup).toContain('aria-label="About Unknown item"');
		expect(markup).toContain('class="rn-infotip-btn"');
		expect(markup).toContain('aria-expanded="false"');
		// Two buttons side by side: the cell, then the "i".
		expect(markup.match(/<button/g)?.length).toBe(2);
	});

	test("the 'i' says when its box is open", () => {
		const markup = renderToStaticMarkup(
			<TradeCell snapshot={snapshot} stack={stack} tip={tips(stack.itemId)} />
		);
		expect(markup).toContain('aria-expanded="true"');
	});

	test("a still cell keeps its title for the mouse and gets the 'i'", () => {
		const markup = renderToStaticMarkup(
			<TradeCell snapshot={snapshot} stack={stack} tip={tips(null)} />
		);
		expect(markup).toContain('title="Unknown item x2"');
		expect(markup).toContain('aria-label="About Unknown item"');
	});

	test("without a box there is no 'i'", () => {
		const markup = renderToStaticMarkup(
			<TradeCell snapshot={snapshot} stack={stack} />
		);
		expect(markup).not.toContain("rn-infotip-btn");
	});
});

test("an offer of just now was not sent in a minute from now", () => {
	const now = Date.parse("2026-12-30T07:00:00.000Z");
	expect(timeSince("2026-12-30T07:00:00.000Z", now)).toBe("a minute ago");
	expect(timeSince("2026-12-30T07:00:05.000Z", now)).toBe("a minute ago");
	expect(timeSince("2026-12-30T05:00:00.000Z", now)).toBe("2 hours ago");
});
