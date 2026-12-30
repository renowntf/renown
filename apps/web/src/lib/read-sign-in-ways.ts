// Reads which ways an account can sign in. A read that failed is not an
// account without any: the account page then says so and offers Retry.

import {
	type SignInMethods,
	type SignInRow,
	signInMethods,
} from "./account-sign-in";

export type SignInWays = SignInMethods | "failed";

type ListAccounts = () => Promise<{
	data: readonly SignInRow[] | null;
	error: unknown;
}>;

export async function readSignInWays(list: ListAccounts): Promise<SignInWays> {
	try {
		const { data, error } = await list();
		return error || !data ? "failed" : signInMethods(data);
	} catch {
		return "failed";
	}
}

/** The ways asked for before the session check ended, or a new read when
 * nobody asked that early or the early one failed. */
export async function finishSignInWays(
	early: Promise<SignInWays> | null,
	list: ListAccounts
): Promise<SignInWays> {
	const found = await early;
	return found === null || found === "failed" ? readSignInWays(list) : found;
}
