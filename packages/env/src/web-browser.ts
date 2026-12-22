// What the browser gets for "@renown/env/web" (package.json "exports",
// condition "browser"): the public values alone, without the checker, which
// is about 25 KB on every page. web.ts has checked them already: next.config.ts
// reads it at the start of every build, and the server again when it runs.

import type { env as checked } from "./web";

export const env: Pick<
	typeof checked,
	| "NEXT_PUBLIC_ALCHEMY_HOSTING"
	| "NEXT_PUBLIC_ALCHEMY_URL"
	| "NEXT_PUBLIC_SERVER_URL"
> = {
	NEXT_PUBLIC_ALCHEMY_HOSTING:
		process.env.NEXT_PUBLIC_ALCHEMY_HOSTING === "1" ? "1" : undefined,
	NEXT_PUBLIC_ALCHEMY_URL: process.env.NEXT_PUBLIC_ALCHEMY_URL || undefined,
	NEXT_PUBLIC_SERVER_URL: process.env.NEXT_PUBLIC_SERVER_URL as string,
};
