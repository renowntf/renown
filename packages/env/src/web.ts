import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
	client: {
		NEXT_PUBLIC_SERVER_URL: z.url(),
	},
	emptyStringAsUndefined: true,
	runtimeEnv: {
		NEXT_PUBLIC_SERVER_URL: process.env.NEXT_PUBLIC_SERVER_URL,
		RENOWN_INTERNAL_API_URL: process.env.RENOWN_INTERNAL_API_URL,
	},
	server: {
		// Where server-rendered pages reach the API, for example
		// http://server:3000 inside Docker. Falls back to NEXT_PUBLIC_SERVER_URL.
		RENOWN_INTERNAL_API_URL: z.url().optional(),
	},
});
