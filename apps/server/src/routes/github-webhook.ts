import { env } from "@renown/env/server";
import { Clock, Effect } from "effect";
import type { Hono } from "hono";

import { grantEarnedCosmetics } from "../cosmetics-earned";
import { markMergedPull } from "../github/account-links-store";
import { forgetOrgContributors, mergedPullOf } from "../github/contributors";
import { verifyGithubSignature } from "../github/webhook-signature";
import { type AppEnv, orUnavailable, refuse, route } from "../http";
import { linkRound, syncMembersSoon } from "../link-sync";
import { Database } from "../services/database";

// GitHub's webhook for the renowntf/renown repo: a merged pull request
// (`pull_request`, action `closed`, `merged` true, in a public renowntf repo)
// makes its author's linked GitHub count at once, with the Contributor title
// and Discord role, then starts a full round (link-sync.ts) that reads the
// org again. Every delivery must carry GitHub's HMAC SHA-256 signature made
// with GITHUB_WEBHOOK_SECRET; an unsigned or wrongly signed one is refused,
// and so is every delivery while the secret is unset. GitHub's `ping` is
// answered once signed.

export const GITHUB_WEBHOOK_PATH = "/api/github/webhook";
/** GitHub caps a delivery at 25 MB; a pull request event is far smaller. */
const MAX_BODY_BYTES = 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

export function registerGithubWebhookRoutes(app: Hono<AppEnv>): void {
	app.post(
		GITHUB_WEBHOOK_PATH,
		route(
			Effect.fn("POST /api/github/webhook")(function* (c) {
				const secret = env.GITHUB_WEBHOOK_SECRET;
				if (!secret) {
					return yield* refuse(
						503,
						"The GitHub webhook is not set up",
						NO_STORE
					);
				}
				const length = Number(c.req.header("content-length") ?? "0");
				if (length > MAX_BODY_BYTES) {
					return yield* refuse(413, "Delivery too large", NO_STORE);
				}
				const body = yield* Effect.promise(() => c.req.text());
				if (
					body.length > MAX_BODY_BYTES ||
					!verifyGithubSignature(
						secret,
						body,
						c.req.header("x-hub-signature-256")
					)
				) {
					return yield* refuse(401, "Invalid signature", NO_STORE);
				}
				const event = c.req.header("x-github-event");
				if (event === "ping") {
					return c.json({ ok: true }, 200, NO_STORE);
				}
				let parsed: unknown = null;
				try {
					parsed = JSON.parse(body);
				} catch {
					return yield* refuse(400, "Invalid delivery", NO_STORE);
				}
				const merged = mergedPullOf(event, parsed);
				if (!merged) {
					// Signed, but not a merged pull request: nothing to do.
					return c.json({ counted: false, ok: true }, 200, NO_STORE);
				}
				const database = yield* Database;
				const now = yield* Clock.currentTimeMillis;
				const steamId = yield* database
					.run(async (db) => {
						const linked = await markMergedPull(
							db,
							merged.authorId,
							new Date(now)
						);
						if (linked) {
							await grantEarnedCosmetics(db, linked, new Date(now));
							syncMembersSoon(db, { steamId: linked });
						}
						// The full read, in the background: GitHub has the merge now.
						forgetOrgContributors();
						linkRound(db, now).catch(() => undefined);
						return linked;
					})
					.pipe(
						orUnavailable(
							"The merged pull request could not be counted right now"
						)
					);
				return c.json(
					{ counted: true, linked: steamId !== null, ok: true },
					200,
					NO_STORE
				);
			})
		)
	);
}
