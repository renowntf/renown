"use client";

// The Steam friends list of the party panel: asked for while the panel is
// open, at most once a minute, and again on "try again".

import { env } from "@renown/env/web";
import type { FriendsAnswer } from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

import { parseFriendsAnswer } from "./party-parse";
import type { PartyFriends } from "./party-state";

/** The friends list is asked for at most this often while it is open. */
const FRIENDS_MS = 60_000;

/** The friends list, asked for while `open` is true. */
export function usePartyFriends(open: boolean): PartyFriends {
	const [friendsAnswer, setFriendsAnswer] = useState<FriendsAnswer | null>(
		null
	);
	const [friendsStatus, setFriendsStatus] =
		useState<PartyFriends["status"]>("idle");
	const friendsAt = useRef(0);
	const [friendsTick, setFriendsTick] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: friendsTick asks again
	useEffect(() => {
		if (!open) {
			return;
		}
		const controller = new AbortController();
		async function load() {
			setFriendsStatus((current) =>
				current === "ready" ? current : "loading"
			);
			try {
				const response = await fetch(
					new URL("/api/renown/friends", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				const answer = response.ok
					? parseFriendsAnswer(await response.json().catch(() => null))
					: null;
				friendsAt.current = Date.now();
				if (answer) {
					setFriendsAnswer(answer);
					setFriendsStatus("ready");
				} else {
					setFriendsStatus("error");
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				friendsAt.current = Date.now();
				setFriendsStatus("error");
			}
		}
		// Opening the panel again within a minute shows the list from before.
		// Its Invite buttons follow the party answer, which is newer.
		const age = Date.now() - friendsAt.current;
		if (friendsTick > 0 || age >= FRIENDS_MS) {
			void load();
		}
		const interval = window.setInterval(() => {
			if (document.visibilityState !== "hidden") {
				void load();
			}
		}, FRIENDS_MS);
		return () => {
			controller.abort();
			window.clearInterval(interval);
		};
	}, [open, friendsTick]);

	return {
		answer: friendsAnswer,
		reload: () => setFriendsTick((value) => value + 1),
		status: friendsStatus,
	};
}
