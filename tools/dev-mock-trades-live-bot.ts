// The bot's side of a live trade in the trading mock (see dev-mock-trades.ts):
// it comes to the counter, says hello, puts tokens down, answers chat, readies
// up after the merc and confirms after them. EXAMPLE DATA ONLY.

import { stackTotal, tradableStacks } from "../packages/game-data/src/index";
import {
	itemsLine,
	type Live,
	say,
	settleLive,
	touch,
	unready,
} from "./dev-mock-trades-live";
import { MERCS } from "./dev-mock-trades-players";

const BOT_LINES = [
	"Sounds fair to me.",
	"Ready when you are.",
	"Put one more down and it is a deal.",
	"Good trade. See you on the field.",
];

/** The bot's part of a live trade, checked a few times a second. */
export function runBot(live: Live, botId: string, humanId: string) {
	const bot = MERCS.get(botId);
	const mine = live.sides[botId];
	const theirs = live.sides[humanId];
	if (!(bot && mine && theirs)) {
		return;
	}
	const joinAt = live.startedAt + 1800;
	let placed = false;
	let greeted = false;
	let answered = 0;
	const timer = setInterval(() => {
		const now = Date.now();
		if (live.closedAt) {
			clearInterval(timer);
			return;
		}
		if (live.status === "waiting") {
			if (now >= joinAt) {
				mine.present = true;
				live.status = "open";
				say(live, null, `${bot.displayName} came to the counter.`);
			}
			return;
		}
		if (!greeted && now >= joinAt + 900) {
			greeted = true;
			say(live, botId, "Hey. What do you need?");
			return;
		}
		if (!placed && now >= joinAt + 3200) {
			placed = true;
			const picks = tradableStacks(bot.tokens).slice(0, 2);
			mine.items = picks.map((pick, index) => ({
				count: index === 0 ? 1 : Math.min(2, pick.count),
				itemId: pick.itemId,
			}));
			unready(live);
			say(
				live,
				null,
				`${bot.displayName} put down ${itemsLine(stackTotal(mine.items))}.`
			);
			return;
		}
		const lines = live.chat.filter((line) => line.from === humanId).length;
		if (lines > answered && now - live.touchedAt > 1300) {
			answered = lines;
			say(live, botId, BOT_LINES[(lines - 1) % BOT_LINES.length] ?? "Deal.");
			return;
		}
		if (!placed || now - live.touchedAt < 1600) {
			return;
		}
		if (theirs.ready && !mine.ready) {
			mine.ready = true;
			say(live, null, `${bot.displayName} is ready.`);
			return;
		}
		if (theirs.confirmed && mine.ready && !mine.confirmed) {
			mine.confirmed = true;
			touch(live);
			settleLive(live);
		}
	}, 400);
}
