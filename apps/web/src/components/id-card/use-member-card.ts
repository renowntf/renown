"use client";

import { env } from "@renown/env/web";
import { type MemberCard, parseMemberCard } from "@renown/game-data";
import { useEffect, useState } from "react";

/** A merc's Renown number (#289); null while unknown or when they have none. */
export function useMemberCard(steamId: string): MemberCard | null {
	const [card, setCard] = useState<MemberCard | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL(
				`/api/renown/member-card/${encodeURIComponent(steamId)}`,
				env.NEXT_PUBLIC_SERVER_URL
			),
			{ cache: "no-store", signal: controller.signal }
		)
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setCard(parseMemberCard(answer)))
			.catch(() => {
				// No answer: no chip.
			});
		return () => controller.abort();
	}, [steamId]);
	return card?.steamId === steamId ? card : null;
}
