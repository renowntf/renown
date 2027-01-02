// The preview writes every mail to a folder, so all of them can be looked at
// without sending one.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	ACCOUNT_EMAIL_IDS,
	EMAIL_EXAMPLE_VARIANTS,
	EMAIL_TEMPLATE_IDS,
	LAYOUT_MARK,
} from "../src/index";
import { PREVIEW_MAILS, writeMail } from "../tools/preview-mails";

const dir = mkdtempSync(join(tmpdir(), "renown-mails-"));

afterAll(() => rmSync(dir, { force: true, recursive: true }));

describe("the mail preview", () => {
	test("writes the HTML and the plain text of every mail, and sends none", () => {
		const fetched = spyOn(globalThis, "fetch");
		for (const { name, render } of PREVIEW_MAILS) {
			writeMail(dir, name, render());
		}
		expect(fetched).not.toHaveBeenCalled();
		fetched.mockRestore();

		const names = [
			...EMAIL_TEMPLATE_IDS,
			...Object.keys(EMAIL_EXAMPLE_VARIANTS),
			...ACCOUNT_EMAIL_IDS.map((id) => `account-${id}`),
		];
		expect(readdirSync(dir).sort()).toEqual(
			names.flatMap((name) => [`${name}.html`, `${name}.txt`]).sort()
		);
		for (const name of names) {
			expect(readFileSync(join(dir, `${name}.html`), "utf8")).toContain(
				LAYOUT_MARK
			);
			expect(readFileSync(join(dir, `${name}.txt`), "utf8")).toStartWith(
				"Subject: "
			);
		}
	});
});
