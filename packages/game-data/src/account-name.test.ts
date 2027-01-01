import { expect, test } from "bun:test";

import { ACCOUNT_NAME_MAX, accountNameProblem } from "./account-name";

test("a name has 2 to 32 characters a reader can see", () => {
	expect(accountNameProblem("Example Merc")).toBeNull();
	expect(accountNameProblem("é".repeat(ACCOUNT_NAME_MAX))).toBeNull();
	expect(accountNameProblem("x".repeat(ACCOUNT_NAME_MAX + 1))).toContain(
		"at most"
	);
	for (const empty of ["", "x", "   ", "\u0001\u0002\u0003", " x "]) {
		expect(accountNameProblem(empty)).toContain("at least");
	}
});
