import { beforeAll, describe, expect, test } from "bun:test";
import type { DailyDuty } from "@renown/game-data";
import { DEFAULT_TUNABLES } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as DailyDutyModule from "./daily-duty";
import type * as DutyNoticeModule from "./duty-notice";

// The daily duty card and the Play reminder print a day's bars as the API
// credits them: the punch's bar and a bar star's together. Day 3 pays 4,
// day 21 pays 19.

let view: typeof DailyDutyModule;
let notice: typeof DutyNoticeModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	view = await import("./daily-duty");
	notice = await import("./duty-notice");
}, 30_000);

function card(streak: number): DailyDuty {
	return {
		best: streak,
		boostUntil: null,
		rerolls: 0,
		slips: 0,
		streak,
		today: false,
		todayBy: null,
		total: streak,
	};
}

function cardHtml(streak: number): string {
	const { DailyDutyCard } = view;
	return renderToStaticMarkup(
		<DailyDutyCard
			busy={false}
			duty={card(streak)}
			name="#1"
			onReport={async () => true}
			values={DEFAULT_TUNABLES}
		/>
	);
}

function noticeHtml(streak: number): string {
	const { DutyNoticeButton } = notice;
	return renderToStaticMarkup(
		<DutyNoticeButton
			duty={card(streak)}
			onOpen={() => undefined}
			values={DEFAULT_TUNABLES}
		/>
	);
}

describe("daily duty card", () => {
	test("day 3 shows the 4 bars it pays", () => {
		const html = cardHtml(2);
		expect(html).toContain("Today&#x27;s punch: 4 Australium bars");
		expect(html).toContain("Day 3, pays 4 bars");
		expect(html).toContain("Report 3 days in a row: 4 Australium bars.");
		expect(html).not.toContain("3 more Australium bars");
		expect(html).not.toContain("+3 bars");
		expect(noticeHtml(2)).toContain("+100 XP");
		expect(noticeHtml(2)).toContain('aria-label="4 Australium bars"');
	});

	test("star day 21 shows its true total", () => {
		const html = cardHtml(20);
		expect(html).toContain("Today&#x27;s punch: 19 Australium bars");
		expect(html).toContain("Day 21, pays 19 bars");
		expect(html).toContain("Report 21 days in a row: 19 Australium bars.");
		expect(html).not.toContain("18 more Australium bars");
		expect(html).not.toContain("+18 bars");
		expect(noticeHtml(20)).toContain('aria-label="19 Australium bars"');
	});

	test("a plain day's reminder names its bar", () => {
		expect(noticeHtml(0)).toContain('aria-label="1 Australium bar"');
	});

	test("a star day's reminder names what the star pays", () => {
		expect(noticeHtml(13)).toContain("+1,100 XP");
		expect(noticeHtml(13)).toContain("A Squad Banner");
	});
});

describe("daily duty without a card", () => {
	const wait = (authenticated: boolean, failed: boolean) => {
		const { DailyDutyWait } = view;
		return renderToStaticMarkup(
			<DailyDutyWait
				authenticated={authenticated}
				failed={failed}
				onRetry={() => undefined}
				values={DEFAULT_TUNABLES}
			/>
		);
	};

	test("a failed answer says so and offers another try", () => {
		const html = wait(true, true);
		expect(html).toContain("Could not load your time card");
		expect(html).toContain("Try again");
	});

	test("a slow answer shows the card on its way", () => {
		const html = wait(true, false);
		expect(html).toContain("Fetching your time card");
		expect(html).not.toContain("Try again");
	});

	test("a visitor reads what the days pay, with no progress", () => {
		const html = wait(false, false);
		expect(html).toContain("Report 3 days in a row: 4 Australium bars.");
		expect(html).not.toContain("0 of 3 days");
	});
});
