import { beforeAll, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as AuthClientModule from "@/lib/auth-client";
import { patientFetch } from "@/lib/patient-fetch";
import {
	SessionCheckFailed,
	SessionCheckPage,
	sessionCheckFailed,
} from "./session-check";

// The masthead's "Checking Steam" is better-auth's session check. Through
// the auth client's patientFetch it always ends: a fetch that never answers
// becomes the error with Try again, and one failure before the answer still
// signs the merc in.

let makeAuthClient: typeof AuthClientModule.makeAuthClient;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ makeAuthClient } = await import("@/lib/auth-client"));
}, 30_000);

const QUICK = { retryDelaysMs: [1, 1], timeoutMs: 20 };

const SESSION = {
	session: {
		createdAt: "2026-12-11T00:00:00.000Z",
		expiresAt: "2027-01-11T00:00:00.000Z",
		id: "s1",
		token: "t1",
		updatedAt: "2026-12-11T00:00:00.000Z",
		userId: "u1",
	},
	user: {
		createdAt: "2026-12-11T00:00:00.000Z",
		email: "steam-1@renown.tf",
		emailVerified: false,
		id: "u1",
		name: "Merc",
		updatedAt: "2026-12-11T00:00:00.000Z",
	},
};

interface SessionValue {
	data: { user?: { id?: string } } | null;
	error: unknown;
	isPending: boolean;
	refetch: () => Promise<void>;
}

/** The session check as the masthead sees it, run once to its end. */
async function checkSession(
	fetch: (
		input: string | URL | Request,
		init?: RequestInit
	) => Promise<Response>
): Promise<SessionValue> {
	const client = makeAuthClient(patientFetch({ ...QUICK, fetch }));
	const atom = (
		client.$store.atoms as Record<
			string,
			{ get: () => SessionValue; listen: (fn: () => void) => () => void }
		>
	).session;
	if (!atom) {
		throw new Error("better-auth has no session atom");
	}
	const stop = atom.listen(() => undefined);
	await atom.get().refetch();
	const value = atom.get();
	stop();
	return value;
}

describe("the masthead's session check", () => {
	test("a fetch that never resolves ends in the error state with Try again", async () => {
		let calls = 0;
		const value = await checkSession(() => {
			calls += 1;
			return new Promise<Response>(() => undefined);
		});
		expect(calls).toBe(3);
		expect(value.isPending).toBe(false);
		expect(value.data).toBeNull();
		expect(sessionCheckFailed(value)).toBe(true);
		const html = renderToStaticMarkup(
			<SessionCheckFailed onRetry={() => undefined} />
		);
		expect(html).toContain('role="alert"');
		expect(html).toContain("Could not reach Renown to check your sign-in.");
		expect(html).toContain(">Try again</button>");
		expect(html).not.toContain("Checking Steam");
	});

	test("as a page's body: only the words and Try again, no sign-in", () => {
		const html = renderToStaticMarkup(
			<SessionCheckPage label="Items" onRetry={() => undefined} />
		);
		expect(html).toContain('aria-label="Items"');
		expect(html).toContain("Could not reach Renown to check your sign-in.");
		expect(html).toContain(">Try again</button>");
		expect(html).not.toMatch(/sign in with steam|log in/i);
		// The masthead already raises the alert.
		expect(html).not.toContain('role="alert"');
	});

	test("one failure, then the answer: the merc is signed in", async () => {
		let calls = 0;
		const value = await checkSession(() => {
			calls += 1;
			return calls === 1
				? Promise.reject(new TypeError("Failed to fetch"))
				: Promise.resolve(Response.json(SESSION));
		});
		expect(calls).toBe(2);
		expect(value.isPending).toBe(false);
		expect(value.data?.user?.id).toBe("u1");
		expect(sessionCheckFailed(value)).toBe(false);
	});

	test("a guest is a guest, not an error", async () => {
		const value = await checkSession(() =>
			Promise.resolve(Response.json(null))
		);
		expect(value.data).toBeNull();
		expect(sessionCheckFailed(value)).toBe(false);
	});

	test("only a finished check with no answer counts as failed", () => {
		const error = new Error("down");
		expect(sessionCheckFailed({ data: null, error, isPending: true })).toBe(
			false
		);
		expect(
			sessionCheckFailed({ data: { user: {} }, error, isPending: false })
		).toBe(false);
		expect(
			sessionCheckFailed({
				data: null,
				error: { status: 401 },
				isPending: false,
			})
		).toBe(false);
		expect(
			sessionCheckFailed({
				data: null,
				error: { status: 503 },
				isPending: false,
			})
		).toBe(true);
	});
});
