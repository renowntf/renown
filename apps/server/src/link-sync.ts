import { env } from "@renown/env/server";
import { Effect } from "effect";
import type { Db } from "mongodb";

import { type DiscordBot, discordBotOf } from "./discord/guild-roles";
import { type SyncScope, syncDiscordMembers } from "./discord/member-sync";
import { settleAllLinks } from "./github/account-links-store";
import { checkContributors } from "./github/contributor-check";
import type { GithubReader } from "./github/contributors";
import { Database } from "./services/database";

// The linked accounts' round: every hour links nobody came back for are kept,
// the Contributor badge follows the merged pull requests of renowntf/renown
// (github/contributor-check.ts: the whole history once, GitHub again every
// six hours), and linked Discord members get their roles and boost read
// (discord/member-sync.ts). A merged pull request (routes/github-webhook.ts),
// a new link and an unlink sync their own merc at once. A failed read
// changes nothing; the next round tries again.

const ROUND_EVERY = "1 hour";

/** GitHub, read with the global fetch at call time. */
export function linkReader(): GithubReader {
	return {
		fetch: (url, init) => fetch(url, init),
		...(env.GITHUB_TOKEN ? { token: env.GITHUB_TOKEN } : {}),
	};
}

/** The Renown bot on its Discord server, or null while either is unset. */
export function linkBot(): DiscordBot | null {
	return discordBotOf(env, (url, init) => fetch(url, init));
}

/** Discord's side for some members, in the background. Never throws. */
export function syncMembersSoon(db: Db, scope: SyncScope): void {
	const bot = linkBot();
	if (bot) {
		syncDiscordMembers(db, bot, scope, Date.now()).catch(() => undefined);
	}
}

/** GitHub's side, then Discord's for everyone. */
export async function linkRound(db: Db, now: number): Promise<string[]> {
	await settleAllLinks(db, linkReader(), now);
	// GitHub not answering must not hold Discord's side back.
	let failure: unknown = null;
	await checkContributors(db, linkReader(), now).catch((error: unknown) => {
		failure = error;
	});
	const bot = linkBot();
	const missing = bot
		? (await syncDiscordMembers(db, bot, { all: true }, now)).missing
		: [];
	if (failure) {
		throw failure;
	}
	return missing;
}

let lastMissing = "";

/** The hourly round, forked at start. */
export const linkRounds = Effect.forever(
	Database.use((database) =>
		database.run((db) => linkRound(db, Date.now()))
	).pipe(
		Effect.tap((missing) => {
			// Said once per change: the roles a server admin must make or move.
			const text = missing.join(", ");
			if (text === lastMissing) {
				return Effect.void;
			}
			lastMissing = text;
			return text
				? Effect.logWarning(
						`The Renown bot cannot give these Discord roles (give it Manage Roles, and keep them below its own role): ${text}`
					)
				: Effect.void;
		}),
		Effect.catchCause((cause) =>
			Effect.logWarning("The linked accounts round failed", cause)
		),
		Effect.andThen(Effect.sleep(ROUND_EVERY))
	)
);
