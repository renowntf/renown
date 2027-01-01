import { afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import type { ComponentType, ContextType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The account, security and enlistment pages when the session check got no
// answer: they say so and offer another try, and only a guest is asked to sign in.

const NO_ANSWER = { data: null, error: { status: 503 }, isPending: false };
const GUEST = { data: null, error: null, isPending: false };
const FAILED = "Could not reach Renown to check your sign-in.";
const LOGIN_LINK = 'href="/login"';
const STEAM_BUTTON = 'data-testid="steam-sign-in"';

const given: { value: typeof GUEST | typeof NO_ANSWER | null } = {
	value: null,
};

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const real = { ...(await import("../lib/use-session")) };
	mock.module("../lib/use-session", () => ({
		...real,
		useSession: () => {
			const session = real.useSession();
			return given.value
				? { ...given.value, refetch: () => Promise.resolve() }
				: session;
		},
	}));
});

afterEach(() => {
	given.value = null;
});

function markup(Page: ComponentType, session: typeof given.value): string {
	given.value = session;
	return renderToStaticMarkup(
		<AppRouterContext.Provider
			value={{} as ContextType<typeof AppRouterContext>}
		>
			<Page />
		</AppRouterContext.Provider>
	);
}

describe("a session check without an answer", () => {
	test("the security page offers Try again, and a guest Sign in", async () => {
		const { WiredSecurity } = await import("./security/wired-security");
		const failed = markup(WiredSecurity, NO_ANSWER);
		expect(failed).toContain(FAILED);
		expect(failed).not.toContain(LOGIN_LINK);
		const guest = markup(WiredSecurity, GUEST);
		expect(guest).toContain(LOGIN_LINK);
		expect(guest).not.toContain(FAILED);
	});

	test("the account page offers Try again, and a guest Sign in", async () => {
		const { default: AccountPage } = await import("../app/account/page");
		const failed = markup(AccountPage, NO_ANSWER);
		expect(failed).toContain(FAILED);
		expect(failed).not.toContain(LOGIN_LINK);
		const guest = markup(AccountPage, GUEST);
		expect(guest).toContain(LOGIN_LINK);
		expect(guest).not.toContain(FAILED);
	});

	test("the enlistment page offers Try again, and a guest the Steam button", async () => {
		const { default: EnlistPage } = await import("../app/enlist/page");
		const failed = markup(EnlistPage, NO_ANSWER);
		expect(failed).toContain(FAILED);
		expect(failed).not.toContain(STEAM_BUTTON);
		const guest = markup(EnlistPage, GUEST);
		expect(guest).toContain(STEAM_BUTTON);
		expect(guest).not.toContain(FAILED);
	});
});
