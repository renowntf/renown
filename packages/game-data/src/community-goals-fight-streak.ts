// Community goals: the killstreak as the fight plays it. A tally counts in
// the hour it closes; an hour that made its count keeps the streak, one that
// did not (or had no play) ends it. Not re-exported.

import { COMMUNITY_HOUR_MS } from "./community-goals-counters";
import { type Fight, note, repairTo } from "./community-goals-fight-state";
import { iso } from "./community-goals-plan";
import { communityStreakBonus } from "./community-goals-state";

/** Closes the killstreak's hours that ended by `t`. */
export function closeStreak(f: Fight, t: number): void {
	const rule = f.streakRule;
	if (!rule) {
		return;
	}
	const { streak } = f;
	if (streak.hour >= 0 && (streak.hour + 1) * COMMUNITY_HOUR_MS <= t) {
		const hourEnd = (streak.hour + 1) * COMMUNITY_HOUR_MS;
		if (streak.hourCount >= Math.max(Number.MIN_VALUE, rule.min)) {
			const before = communityStreakBonus(f.goal, streak.current);
			streak.current =
				streak.lastHour === streak.hour - 1 ? streak.current + 1 : 1;
			streak.lastHour = streak.hour;
			streak.best = Math.max(streak.best, streak.current);
			const bonus = communityStreakBonus(f.goal, streak.current);
			if (bonus !== before) {
				f.streakHistory.push({ at: iso(hourEnd), bonus });
			}
			if (streak.current % f.streakEvery === 0) {
				repairTo(f, hourEnd);
				note(f, hourEnd, { kind: "killstreak", streak: streak.current });
			}
		}
		streak.hour = -1;
		streak.hourCount = 0;
	}
	const breaks = (streak.lastHour + 2) * COMMUNITY_HOUR_MS;
	if (streak.current > 0 && breaks <= t) {
		if (streak.current >= f.streakEvery) {
			repairTo(f, breaks);
			note(f, breaks, { kind: "killstreak-ended", streak: streak.current });
		}
		if (communityStreakBonus(f.goal, streak.current) !== 0) {
			f.streakHistory.push({ at: iso(breaks), bonus: 0 });
		}
		streak.current = 0;
	}
}

/** Adds `count` to the killstreak's hour `hour` (index since 1970). */
export function countStreak(f: Fight, hour: number, count: number): void {
	if (f.streak.hour !== hour) {
		f.streak.hour = hour;
		f.streak.hourCount = 0;
	}
	f.streak.hourCount += count;
}
