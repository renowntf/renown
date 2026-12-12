"use client";

// Asks what waits for the player and publishes it for the "!" marks
// (new-marks.ts): pass rewards earned and not claimed, and a birthday crate
// to open or a friend's cake to send. Draws nothing. The portal mounts it
// afresh when the player leaves the Pass or Items, so a claim made there
// takes its mark with it.

import type { PortalSnapshot } from "@renown/game-data";
import {
	battlePassSeasonAt,
	giftState,
	isBirthdayWeek,
	passForSeason,
	premiumColumnOf,
} from "@renown/game-data";
import { useEffect } from "react";

import { passLevel } from "../portal/season-pass-level";
import { rewardState } from "../season-pass-view";
import { useBirthday } from "../use-birthday";
import { useSeasonPass } from "../use-season-pass";
import { publishWaiting } from "./new-marks";

type PassAnswer = ReturnType<typeof useSeasonPass>;

/** True when a reward on the pass is earned and can be claimed now: the
 * same test as the pass's own Claim all (season-pass-sheet.tsx). Only on the
 * API's answer: a preview pass keeps its claims on one page. */
function passWaits(snapshot: PortalSnapshot, answer: PassAnswer): boolean {
	const { localClaims, source, state, steam } = answer;
	if (source !== "api" || steam !== null || state === null) {
		return false;
	}
	const season = battlePassSeasonAt(
		snapshot.season,
		new Date(),
		state.seasonId
	);
	const pass = passForSeason(season, { theme: state.theme ?? undefined });
	const premiumColumn = state.premiumColumn ?? premiumColumnOf(snapshot.season);
	const premiumOpen = premiumColumn === "on" && state.premium;
	const claimed = new Set([...state.claimed, ...localClaims]);
	const { level } = passLevel(pass.levels, state, true, snapshot.progression);
	return pass.rewards.some(
		(reward) =>
			rewardState(reward, level, claimed, premiumOpen) === "earned" &&
			(reward.track === "free" || premiumColumn !== "hidden")
	);
}

export function TabMarksWatch({
	authenticated,
	snapshot,
}: {
	authenticated: boolean;
	snapshot: PortalSnapshot;
}) {
	const pass = useSeasonPass(authenticated);
	const { status } = useBirthday(authenticated);
	const passWaiting = authenticated && passWaits(snapshot, pass);
	const now = new Date();
	const giftsWaiting =
		status !== null &&
		(giftState(status, now) === "ready" ||
			status.friends.some(
				(friend) => !friend.sliceSent && isBirthdayWeek(friend.birthday, now)
			));
	useEffect(() => {
		const waiting: string[] = [];
		if (passWaiting) {
			waiting.push("pass");
		}
		if (giftsWaiting) {
			waiting.push("gifts");
		}
		publishWaiting(waiting);
	}, [passWaiting, giftsWaiting]);
	return null;
}
