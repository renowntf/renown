import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { GameLink } from "./game-link";
import { LAUNCH_EVENT, type Launch } from "./launch";

// Every Join leaves the site the same way. Example data only.

const ADDRESS = "203.0.113.5:27015";
const realWindow = globalThis.window;
const location = { href: "" };
let launches: { detail: Launch; type: string }[] = [];

beforeEach(() => {
	launches = [];
	location.href = "";
	globalThis.window = {
		dispatchEvent: (event: CustomEvent<Launch>) => {
			launches.push({ detail: event.detail, type: event.type });
			return true;
		},
		location,
	} as unknown as typeof window;
});

afterEach(() => {
	globalThis.window = realWindow;
});

describe("a Join that is a link", () => {
	test("keeps the server's address as its link", () => {
		const html = renderToStaticMarkup(
			<GameLink address={ADDRESS} label="Join Example" testId="example-join">
				Join
			</GameLink>
		);
		expect(html).toContain(`href="steam://connect/${ADDRESS}"`);
		expect(html).toContain('aria-label="Join Example"');
		expect(html).toContain('data-testid="example-join"');
	});

	test("a press opens TF2 once, with the loading screen", () => {
		const link = GameLink({
			address: ADDRESS,
			children: "Rejoin",
			mapId: "mvm_decoy",
			verb: "rejoin",
		});
		let prevented = 0;
		link.props.onClick({
			preventDefault: () => {
				prevented += 1;
			},
		});
		// The browser does not follow the link a second time.
		expect(prevented).toBe(1);
		expect(launches).toEqual([
			{
				detail: { connectAddress: ADDRESS, mapId: "mvm_decoy", verb: "rejoin" },
				type: LAUNCH_EVENT,
			},
		]);
		expect(location.href).toBe(`steam://connect/${ADDRESS}`);
	});
});
