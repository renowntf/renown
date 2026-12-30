"use client";

// Feeds the lobby look store the backgrounds equipped on the merc's account
// (my-cosmetics.ts), so they follow the merc to every device. A visitor, and
// an account with no Steam, has none: the device keeps the choice. While the
// session or the account's answer is still on its way, or the answer failed,
// nothing is told, so the device's copy keeps showing.

import { useEffect } from "react";

import { useMyCosmetics } from "../cosmetics/my-cosmetics";
import { ART_SLOTS } from "./account-look";
import { setAccountLook } from "./use-lobby-look";

export function useAccountLook({
	authenticated,
	ready,
}: {
	authenticated: boolean;
	/** True once the session is known. */
	ready: boolean;
}) {
	const { answer, equip } = useMyCosmetics(authenticated && ready);
	useEffect(() => {
		if (!ready || answer.status === "loading" || answer.status === "error") {
			return;
		}
		if (answer.status !== "ready") {
			setAccountLook(null);
			return;
		}
		const { equipped, owned } = answer.data;
		const move = setAccountLook({
			equipped: { loading: equipped.loading, lobby: equipped.lobby },
			owned: new Set(owned),
		});
		// A choice this device made before the account kept it: saved there
		// once. A refusal empties the slot again.
		for (const slot of ART_SLOTS) {
			const key = move[slot];
			if (key) {
				equip(slot, key).catch(() => undefined);
			}
		}
	}, [answer, equip, ready]);
}
