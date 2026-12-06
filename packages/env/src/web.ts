import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
	client: {
		// "1" shows the "Host a Renown server" button that opens Alchemy hosting.
		// Off by default. Turn it on only when Alchemy is publicly launched with
		// billing on, and set NEXT_PUBLIC_ALCHEMY_URL with it.
		NEXT_PUBLIC_ALCHEMY_HOSTING: z.enum(["0", "1"]).optional(),
		// The Alchemy site the button links to, for example https://alchemy.example.
		// There is no default, so the button stays hidden until this is set.
		NEXT_PUBLIC_ALCHEMY_URL: z.url().optional(),
		NEXT_PUBLIC_SERVER_URL: z.url(),
	},
	emptyStringAsUndefined: true,
	runtimeEnv: {
		NEXT_PUBLIC_ALCHEMY_HOSTING: process.env.NEXT_PUBLIC_ALCHEMY_HOSTING,
		NEXT_PUBLIC_ALCHEMY_URL: process.env.NEXT_PUBLIC_ALCHEMY_URL,
		NEXT_PUBLIC_SERVER_URL: process.env.NEXT_PUBLIC_SERVER_URL,
		RENOWN_INTERNAL_API_URL: process.env.RENOWN_INTERNAL_API_URL,
		TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
	},
	server: {
		// Where server-rendered pages reach the API, for example
		// http://server:3000 inside Docker. Falls back to NEXT_PUBLIC_SERVER_URL.
		RENOWN_INTERNAL_API_URL: z.url().optional(),
		// The public Cloudflare Turnstile site key. A runtime variable of the
		// web container, not NEXT_PUBLIC_: a server component reads it per
		// request and passes it to the captcha widget as a prop, so changing it
		// needs no rebuild. Unset: no widget.
		TURNSTILE_SITE_KEY: z.string().min(1).optional(),
	},
});
