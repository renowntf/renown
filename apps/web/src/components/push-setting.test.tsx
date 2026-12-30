import { beforeAll, describe, expect, test } from "bun:test";
import type { PushAnswer } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { PushBody as PushBodyType } from "./push-setting";

let PushBody: typeof PushBodyType;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ PushBody } = await import("./push-setting"));
});

const LOADED: PushAnswer = {
	publicKey: "example-key",
	settings: {
		announcements: true,
		community: false,
		items: true,
		party: true,
		progress: false,
	},
};

const nothing = () => undefined;

describe("the notification switches", () => {
	test("one that saves is marked and keeps the keyboard's focus", () => {
		const html = renderToStaticMarkup(
			<PushBody
				blocked={false}
				busy={false}
				loaded={LOADED}
				on
				onFlip={nothing}
				onRetry={nothing}
				onTurnOff={nothing}
				onTurnOn={nothing}
				place="ready"
				saving={new Set(["party"])}
			/>
		);
		expect(html.match(/role="switch"/g)).toHaveLength(5);
		expect(html.match(/aria-disabled="true"/g)).toHaveLength(1);
		// A disabled switch would drop the focus.
		expect(html).not.toContain('disabled=""');
	});
});
