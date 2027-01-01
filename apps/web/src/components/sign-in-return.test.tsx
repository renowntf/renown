import { beforeAll, expect, test } from "bun:test";
import { Children, isValidElement, type ReactNode } from "react";

import type * as ReturnModule from "../lib/return-path";
import type * as PrivateModule from "./private-server/private-server-screen";
import type * as MenuModule from "./shell/system-menu";
import type * as SupportModule from "./support/support-parts";
import type * as PlayModule from "./workshop/mission-play";

// A visitor who signs in from a page comes back to that page
// (lib/return-path.ts): the link to /login, or a part around it, notes the
// page on a click.

let menu: typeof MenuModule;
let keepReturnPath: typeof ReturnModule.keepReturnPath;
let play: typeof PlayModule;
let server: typeof PrivateModule;
let support: typeof SupportModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ keepReturnPath } = await import("../lib/return-path"));
	server = await import("./private-server/private-server-screen");
	support = await import("./support/support-parts");
	play = await import("./workshop/mission-play");
	menu = await import("./shell/system-menu");
}, 30_000);

interface Props {
	children?: ReactNode;
	href?: string;
	onClick?: unknown;
	onClickCapture?: unknown;
}

/** Whether a click on each link to `href` notes the page. */
function notes(node: ReactNode, href: string, noted = false): boolean[] {
	return Children.toArray(node).flatMap((child) => {
		if (!isValidElement<Props>(child)) {
			return [];
		}
		const { props } = child;
		const here =
			noted ||
			props.onClick === keepReturnPath ||
			props.onClickCapture === keepReturnPath;
		return [
			...(props.href === href ? [here] : []),
			...notes(props.children, href, here),
		];
	});
}

test("signing in for support, a private server, a mission or from the menu comes back", () => {
	const pages = [
		support.SupportSignIn({ why: "Sign in first." }),
		server.PrivateServerSignIn(),
		play.MissionPlaySignIn(),
		menu.MenuSignIn(),
	];
	for (const page of pages) {
		expect(notes(page, "/login")).toEqual([true]);
	}
});

test("a report without an account is no sign-in to come back from", () => {
	const page = support.SupportSignIn({ why: "Sign in first." });
	expect(notes(page, "/report")).toEqual([false]);
});
