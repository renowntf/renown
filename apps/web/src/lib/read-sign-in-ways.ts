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
