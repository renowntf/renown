import { beforeAll, describe, expect, mock, test } from "bun:test";
import { DEFAULT_ADMIN_CONFIG } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type * as RoomModule from "./admin-control-room";
import type * as GateModule from "./admin-gate";

let gate: typeof GateModule;
let AdminControlRoom: typeof RoomModule.AdminControlRoom;

// The panels that read their own admin API show nothing until that answer
// comes, so each stands in as a marker that proves it mounted.
const FETCHING_PANELS = [
	["./admin-enlistments", "AdminEnlistments"],
	["./admin-server-cap", "AdminServerCap"],
	["./admin-chat", "AdminChat"],
	["../notifications/admin-announcements", "AdminAnnouncements"],
	["../portal/admin-match-ratings", "AdminMatchRatings"],
] as const;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	for (const [path, name] of FETCHING_PANELS) {
		mock.module(path, () => ({ [name]: () => <i>{`panel:${name}`}</i> }));
	}
	gate = await import("./admin-gate");
	({ AdminControlRoom } = await import("./admin-control-room"));
});

interface Call {
	init: RequestInit;
	url: string;
}

/** A fetch that answers every call the same way and keeps what it was asked. */
function answering(answer: () => Promise<Response>) {
	const calls: Call[] = [];
	const fetchConfig: GateModule.AdminConfigFetch = (input, init) => {
		calls.push({ init, url: input.toString() });
		return answer();
	};
	return { calls, fetchConfig };
}

/** The markup, or the digest of the error the render threw. */
function render(state: GateModule.AdminGateState): {
	digest?: string;
	markup?: string;
} {
	try {
		return {
			markup: renderToStaticMarkup(
				<gate.AdminGateView room={AdminControlRoom} state={state} />
			),
		};
	} catch (error) {
		return { digest: (error as { digest?: string }).digest };
	}
}

/** Next's not-found signal: the digest notFound() throws with. */
function isNotFound(result: { digest?: string }): boolean {
	return (
		result.digest === "NEXT_NOT_FOUND" ||
		result.digest === "NEXT_HTTP_ERROR_FALLBACK;404"
	);
}

describe("The admin page gate", () => {
	test("renders nothing while the config read is pending", () => {
		expect(render({ status: "pending" })).toEqual({ markup: "" });
	});

	test("asks the API once for the admin config, with the session cookie", async () => {
		const { calls, fetchConfig } = answering(
			async () => new Response(null, { status: 403 })
		);
		await gate.readAdminGate(fetchConfig);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("http://localhost:8787/api/renown/admin/config");
		expect(calls[0]?.init.credentials).toBe("include");
	});

	test("shows the not-found view on a 403, and on any status but 200", async () => {
		const states = await Promise.all(
			[401, 403, 404, 500, 204].map((status) =>
				gate.readAdminGate(
					answering(
						async () =>
							new Response(status === 204 ? null : "{}", {
								status,
							})
					).fetchConfig
				)
			)
		);
		for (const state of states) {
			expect(state).toEqual({ status: "refused" });
			const result = render(state);
			expect(result.markup).toBeUndefined();
			expect(isNotFound(result)).toBe(true);
		}
	});

	test("shows the not-found view on a network error or an unreadable body", async () => {
		const offline = answering(() =>
			Promise.reject(new TypeError("Failed to fetch"))
		);
		const garbled = answering(
			async () => new Response("<html>", { status: 200 })
		);
		const states = await Promise.all(
			[offline, garbled].map(({ fetchConfig }) =>
				gate.readAdminGate(fetchConfig)
			)
		);
		for (const state of states) {
			expect(state).toEqual({ status: "refused" });
			expect(isNotFound(render(state))).toBe(true);
		}
	});

	test("a 200 opens the Season control room with the API's config", async () => {
		const { fetchConfig } = answering(async () =>
			Response.json(DEFAULT_ADMIN_CONFIG)
		);
		const state = await gate.readAdminGate(fetchConfig);
		expect(state).toEqual({ config: DEFAULT_ADMIN_CONFIG, status: "open" });
		const { markup } = render(state);
		expect(markup).toContain("Season control room");
		expect(markup).toContain("mvm_rottenburg");
		expect(markup).not.toContain("Admin role required");
		// Every panel mounts with the room, after the 200.
		for (const [, name] of FETCHING_PANELS) {
			expect(markup).toContain(`panel:${name}`);
		}
		for (const heading of [
			'<p class="rn-eyebrow">Season</p>',
			"Gift crates, cake and TF2&#x27;s party",
			"Community maps",
		]) {
			expect(markup).toContain(heading);
		}
	});

	test("no panel mounts while pending or refused", () => {
		const shut = [render({ status: "pending" }), render({ status: "refused" })];
		for (const result of shut) {
			expect(result.markup ?? "").not.toContain("panel:");
			expect(result.markup ?? "").not.toContain("Season control room");
		}
	});
});
