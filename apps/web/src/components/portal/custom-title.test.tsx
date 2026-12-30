import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CustomTitleForm, type OwnTitle } from "./custom-title";

// The box for a merc's own title (#282). The words are made up.

function noAction(): void {
	// The form is only drawn here.
}

function html(title: Partial<OwnTitle>, worn = false): string {
	return renderToStaticMarkup(
		<CustomTitleForm
			busy={false}
			title={{
				error: null,
				kept: null,
				onSave: noAction,
				onType: noAction,
				typed: "",
				...title,
			}}
			worn={worn}
		/>
	);
}

const OFF = /<button[^>]* disabled=""/;

describe("the custom title form", () => {
	test("empty, it asks for words and cannot be saved", () => {
		const form = html({});
		expect(form).toContain("0 of 24 letters");
		expect(form).toMatch(OFF);
		expect(form).not.toContain('role="alert"');
	});

	test("good words can be saved", () => {
		const form = html({ typed: "Robot Repairman" });
		expect(form).toContain("Save and wear");
		expect(form).not.toMatch(OFF);
	});

	test("a wrong shape and a refusal both show under the box", () => {
		const link = html({ typed: "renown.tf" });
		expect(link).toContain("Leave links out");
		expect(link).toMatch(OFF);
		const refused = html({ error: "Pick other words.", typed: "Example" });
		expect(refused).toContain("Pick other words.");
		expect(refused).toContain('role="alert"');
	});

	test("the words that are on are saved already", () => {
		const words = { kept: "Robot Repairman", typed: "Robot Repairman" };
		expect(html(words, true)).toContain("Saved");
		// Kept but off: saving puts the title on again.
		expect(html(words, false)).toContain("Save and wear");
	});
});
