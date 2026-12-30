import { beforeAll, describe, expect, test } from "bun:test";
import type { MailAnswer } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { MailBody as MailBodyType } from "./mail-setting";

let MailBody: typeof MailBodyType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ MailBody } = await import("./mail-setting"));
});

const READY: MailAnswer = { address: "confirmed", monthly: false, steam: true };

function markup(change: Partial<MailAnswer> = {}, saving = false): string {
	return renderToStaticMarkup(
		<MailBody
			email="scout@example.com"
			loaded={{ ...READY, ...change }}
			onFlip={() => undefined}
			onRetry={() => undefined}
			saving={saving}
		/>
	);
}

describe("the monthly report switch", () => {
	test("is off until it is turned on", () => {
		expect(markup()).toContain('role="switch"');
		expect(markup()).toContain('aria-checked="false"');
		expect(markup({ monthly: true })).toContain('aria-checked="true"');
	});

	test("is marked while it saves and keeps the keyboard's focus", () => {
		expect(markup()).not.toContain("aria-disabled");
		const saving = markup({}, true);
		expect(saving).toContain('aria-disabled="true"');
		// A disabled switch would drop the focus.
		expect(saving).not.toContain('disabled=""');
	});

	test("comes after a confirmed email and a Steam account", () => {
		const unconfirmed = markup({ address: "unconfirmed" });
		expect(unconfirmed).not.toContain('role="switch"');
		expect(unconfirmed).toContain("Send me a confirm link");
		const none = markup({ address: "none" });
		expect(none).not.toContain('role="switch"');
		expect(none).toContain("Add an email");
		const noSteam = markup({ steam: false });
		expect(noSteam).not.toContain('role="switch"');
		expect(noSteam).toContain("Connect Steam first");
	});

	test("one that is on can always be turned off", () => {
		const on = markup({ address: "unconfirmed", monthly: true });
		expect(on).toContain('role="switch"');
		expect(on).toContain("Send me a confirm link");
	});
});
