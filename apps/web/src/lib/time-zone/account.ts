// Takes the time zone a merc picked on their account (/account) into the
// store, on every device they sign in on. Called where the session is read
// anyway, so no page asks for the session just for this.

import { useEffect } from "react";

import { setAccountTimeZone } from "./store";

interface SessionCheck {
	data: { user: { timeZone?: string | null } } | null;
	error: unknown;
	isPending: boolean;
}

/** Signed out it is Auto; a check that failed or still runs changes nothing. */
export function useAccountTimeZone({ data, error, isPending }: SessionCheck) {
	const known = !(isPending || error);
	const zone = data?.user.timeZone ?? null;
	useEffect(() => {
		if (known) {
			setAccountTimeZone(zone);
		}
	}, [known, zone]);
}
