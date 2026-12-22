// What an account keeps besides Better Auth's own fields. `timeZone` is the
// zone the merc picked for the site's times; none means Auto, the browser's.

import { isTimeZone } from "@renown/game-data";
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
