// Whose tab this is: what a tab keeps of a mission is one account's.

import { authClient } from "@/lib/auth-client";

/** The signed-in account's id; null when the API cannot say. */
export async function accountId(): Promise<string | null> {
	try {
		const { data } = await authClient.getSession();
		return data?.user.id ?? null;
	} catch {
		return null;
	}
}
