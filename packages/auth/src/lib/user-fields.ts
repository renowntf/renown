// What an account keeps besides Better Auth's own fields, and what the
// account itself may change. `timeZone` is the zone the merc picked for the
// site's times; none means Auto, the browser's.

import {
	accountNameProblem,
	cleanPlayerName,
	isTimeZone,
} from "@renown/game-data";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { z } from "zod";

export const USER_FIELDS = {
	timeZone: {
		input: true,
		required: false,
		type: "string",
		validator: {
			input: z.string().refine(isTimeZone, "Unknown time zone").nullable(),
		},
	},
} as const;

function refuse(message: string): never {
	throw APIError.fromStatus("BAD_REQUEST", { message });
}

/**
 * Better Auth takes any name and picture, at sign-up and later. Here an
 * account changes its own fields only, a new one gets a readable name, and
 * the picture comes from Steam alone (steam-user.ts).
 */
export function accountFields() {
	return {
		hooks: {
			before: [
				{
					handler: createAuthMiddleware(async (ctx) => {
						const sent = Object.keys(ctx.body ?? {});
						if (sent.some((field) => !Object.hasOwn(USER_FIELDS, field))) {
							refuse("Only the time zone can be changed here");
						}
					}),
					matcher: (ctx: { path?: string }) => ctx.path === "/update-user",
				},
				{
					handler: createAuthMiddleware(async (ctx) => {
						const { image, name } = (ctx.body ?? {}) as Record<string, unknown>;
						if (image !== undefined) {
							refuse("A picture cannot be set here");
						}
						if (typeof name !== "string") {
							return;
						}
						const problem = accountNameProblem(name);
						if (problem) {
							refuse(problem);
						}
						return {
							context: { body: { ...ctx.body, name: cleanPlayerName(name) } },
						};
					}),
					matcher: (ctx: { path?: string }) => ctx.path === "/sign-up/email",
				},
			],
		},
		id: "renown-account-fields",
		version: "0.1.0",
	} satisfies BetterAuthPlugin;
}
