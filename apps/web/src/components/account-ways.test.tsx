import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { SignInMethods } from "@/lib/account-sign-in";

import { AccountWays } from "./account-ways";

function markup(ways: SignInMethods | null): string {
	return renderToStaticMarkup(
		<AccountWays
			email="scout@example.com"
			onRetry={() => undefined}
			ways={ways}
		/>
	);
}

describe("the sign-in list of the account page", () => {
	test("says what is connected", () => {
		const steamOnly = markup({ email: false, steamId: "76561198000000001" });
		expect(steamOnly).toContain("Connected");
		expect(steamOnly).toContain("Not added");
		const emailOnly = markup({ email: true, steamId: null });
		expect(emailOnly).toContain("scout@example.com");
		expect(emailOnly).toContain("Not connected");
	});

	test("a failed read offers Try again and claims nothing is missing", () => {
		const failed = markup(null);
		expect(failed).toContain("Could not read how your account signs in.");
		expect(failed).toContain("Try again</button>");
		expect(failed).not.toContain("Not connected");
		expect(failed).not.toContain("Not added");
	});
});
