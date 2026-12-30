import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as BirthdayModule from "../use-birthday";
import type * as FileModule from "./birthday-view-file";

// #468: the date on file is locked for a year, showing or hiding it never is.

let file: typeof FileModule;
let parseBirthdayStatus: typeof BirthdayModule.parseBirthdayStatus;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	file = await import("./birthday-view-file");
	({ parseBirthdayStatus } = await import("../use-birthday"));
}, 30_000);

const DAY_MS = 86_400_000;
const CHANGE = />Change</;

function card(show: boolean, daysUntilChange: number): string {
	const status = parseBirthdayStatus({
		birthday: { day: 14, month: 3 },
		cake: [],
		changeableAt: new Date(Date.now() + daysUntilChange * DAY_MS).toISOString(),
		friends: [],
		show,
	});
	if (!status) {
		throw new Error("the status was not read");
	}
	return renderToStaticMarkup(
		<file.BirthdayFile
			busy={false}
			onSave={() => Promise.resolve(true)}
			status={status}
		/>
	);
}

describe("the birthday on file", () => {
	test("a locked date can still be shown or hidden", () => {
		const shown = card(true, 200);
		expect(shown).toContain("You can change the date again on");
		expect(shown).toContain("Hide from my profile");
		expect(shown).not.toMatch(CHANGE);
		expect(card(false, 200)).toContain("Show on my profile");
	});

	test("an unlocked date opens the whole form", () => {
		const html = card(true, -1);
		expect(html).toMatch(CHANGE);
		expect(html).not.toContain("Hide from my profile");
	});

	test("the button picks the other choice", () => {
		const picked: boolean[] = [];
		for (const show of [true, false]) {
			const button = file.ShowChoice({
				busy: false,
				onPick: (next) => picked.push(next),
				show,
			});
			button.props.onClick();
		}
		expect(picked).toEqual([false, true]);
	});
});
