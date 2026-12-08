// Where an answer from the cosmetics desk stands, as every hook hands it to
// the screen. "steam": the account has no Steam, so it has no Locker (the
// API's Steam-required answer, lib/steam-required.ts).

import type { SteamFeature } from "@/lib/steam-required";

export type Answer<T> =
	| { status: "loading" }
	| { status: "ready"; data: T }
	| { status: "missing" }
	| { feature: SteamFeature; status: "steam" }
	| { status: "error" };

export const LOADING = { status: "loading" } as const;
export const MISSING = { status: "missing" } as const;
export const ERROR = { status: "error" } as const;
/** The server snapshot of every hook: loading until the page has mounted. */
export const loadingSnapshot = () => LOADING;
