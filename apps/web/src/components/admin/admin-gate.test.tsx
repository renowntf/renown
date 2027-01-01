import { beforeAll, describe, expect, test } from "bun:test";
import type { StaffMe } from "@renown/game-data";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type * as GateModule from "./admin-gate";
import type * as StaffModule from "./admin-staff-context";

let gate: typeof GateModule;
let staff: typeof StaffModule;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	gate = await import("./admin-gate");
	staff = await import("./admin-staff-context");
});

interface Call {
	init: RequestInit;
	url: string;
}

/** A fetch that answers every call the same way and keeps what it was asked. */
function answering(answer: () => Promise<Response>) {
	const calls: Call[] = [];
	const fetchMe = (input: URL, init: RequestInit) => {
		calls.push({ init, url: input.toString() });
		return answer();
	};
	return { calls, fetchMe };
}

/** A frame that shows who it was given, so the test can see it mounted. */
function Frame({ children, me }: { children: ReactNode; me: StaffMe }) {
	return (
		<div>
			{`frame:${me.role}:${me.areas.join(",")}`}
			{children}
		</div>
	);
}

/** The markup, or the digest of the error the render threw. */
function render(
	state: GateModule.AdminGateState,
	children: ReactNode = <i>page</i>
): { digest?: string; markup?: string } {
	try {
		return {
			markup: renderToStaticMarkup(
				<gate.AdminGateView frame={Frame} state={state}>
					{children}
				</gate.AdminGateView>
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

const MOD: StaffMe = {
	areas: ["overview", "moderation", "players"],
	id: "u-mod",
	name: "Mod",
	role: "mod",
};

describe("The admin portal gate", () => {
	test("renders nothing while the staff read is pending", () => {
		expect(render({ status: "pending" })).toEqual({ markup: "" });
	});

	test("asks the API once who is signed in, with the session cookie", async () => {
		const { calls, fetchMe } = answering(
			async () => new Response(null, { status: 403 })
		);
		await gate.readAdminGate(fetchMe);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe("http://localhost:8787/api/renown/admin/me");
		expect(calls[0]?.init.credentials).toBe("include");
	});

	test("shows the not-found view when the API says no", async () => {
		const states = await Promise.all(
			[401, 403, 404, 204].map((status) =>
				gate.readAdminGate(
					answering(
						async () =>
							new Response(status === 204 ? null : JSON.stringify(MOD), {
								status,
							})
					).fetchMe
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

	test("says the page did not load when the API does not answer", async () => {
		const answers = [
			answering(() => Promise.reject(new TypeError("Failed to fetch"))),
			...[429, 500, 502, 503].map((status) =>
				answering(async () => new Response("<html>", { status }))
			),
		];
		const states = await Promise.all(
			answers.map(({ fetchMe }) => gate.readAdminGate(fetchMe))
		);
		for (const state of states) {
			expect(state).toEqual({ status: "unanswered" });
			const { markup } = render(state);
			expect(markup).toContain("This page did not load");
			expect(markup).toContain("Try again");
			expect(markup).not.toContain("<i>page</i>");
			expect(markup).not.toContain("frame:");
		}
	});

	test("a read without an answer leaves an open portal open", () => {
		const open: GateModule.AdminGateState = { me: MOD, status: "open" };
		const unanswered: GateModule.AdminGateState = { status: "unanswered" };
		expect(gate.nextGate(open, unanswered)).toBe(open);
		expect(gate.nextGate({ status: "pending" }, unanswered)).toBe(unanswered);
		const refused: GateModule.AdminGateState = { status: "refused" };
		expect(gate.nextGate(open, refused)).toBe(refused);
		expect(gate.nextGate(unanswered, open)).toBe(open);
	});

	test("shows the not-found view on a bad body or a non-staff role", async () => {
		const answers = [
			answering(async () => new Response("<html>", { status: 200 })),
			answering(async () => Response.json({ ...MOD, role: "user" })),
		];
		const states = await Promise.all(
			answers.map(({ fetchMe }) => gate.readAdminGate(fetchMe))
		);
		for (const state of states) {
			expect(state).toEqual({ status: "refused" });
			expect(isNotFound(render(state))).toBe(true);
		}
	});

	test("staff without the second step get the page that asks for it", async () => {
		const answers = { second_step_needed: "needed", second_step_setup: "setup" };
		for (const [code, step] of Object.entries(answers)) {
			const { fetchMe } = answering(async () =>
				Response.json({ code, error: "Not yet" }, { status: 403 })
			);
			const state = await gate.readAdminGate(fetchMe);
			expect(state).toEqual({ status: "step", step });
			const { markup } = render(state);
			expect(markup).toContain('data-testid="admin-step"');
			expect(markup).not.toContain("<i>page</i>");
			// Set up right here, not on a page they have to find back from.
			expect(markup?.includes("Set up two-step sign-in")).toBe(
				step === "setup"
			);
			expect(markup).not.toContain('href="/account/security"');
		}
	});

	test("a staff answer opens the frame with the page inside", async () => {
		const { fetchMe } = answering(async () => Response.json(MOD));
		const state = await gate.readAdminGate(fetchMe);
		expect(state).toEqual({ me: MOD, status: "open" });
		expect(render(state).markup).toBe(
			"<div>frame:mod:overview,moderation,players<i>page</i></div>"
		);
	});

	test("a page outside the role's areas shows the not-found view", () => {
		const open: GateModule.AdminGateState = { me: MOD, status: "open" };
		const reports = render(
			open,
			<staff.AdminPageFrame page="reports">
				<i>reports</i>
			</staff.AdminPageFrame>
		);
		expect(reports.markup).toContain("<h1>Moderation</h1>");
		expect(reports.markup).toContain("<i>reports</i>");
		for (const page of ["season", "servers", "team", "contracts"] as const) {
			const result = render(
				open,
				<staff.AdminPageFrame page={page}>
					<i>secret</i>
				</staff.AdminPageFrame>
			);
			expect(result.markup).toBeUndefined();
			expect(isNotFound(result)).toBe(true);
		}
	});

	test("no page mounts while pending or refused", () => {
		for (const state of [
			{ status: "pending" },
			{ status: "refused" },
		] as const) {
			expect(render(state).markup ?? "").not.toContain("page");
		}
	});
});
