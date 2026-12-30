"use client";

// What the daily duty streak put in the merc's pocket, for the pocket under
// the punch card (punch-card-pocket.tsx). Same API as use-daily-duty.ts:
//   GET  /api/renown/daily-duty          the whole card, DailyDuty, with
//                                        `banners` (0 to 3), `bannerPlanted`
//                                        and `rerolls` (0 to 3)
//   POST /api/renown/daily-duty/banner   plants a Squad Banner for the merc's
//                                        next mission; answers the whole card,
//                                        or 409 { error } with none to plant or
//                                        one already up
// Errors are { error: string }: 401 signed out, 409 no Steam account, 403 not
// from the site, 503 the API cannot reach its database. An API from before
// the banner leaves `banners` out and answers 404 to the plant.
//
// The API never says a banner was used: the game server takes it at the start
// of the merc's next mission and `bannerPlanted` goes back to false. This
// device remembers seeing it planted, so it can say the banner flew. It
// remembers that per account: two mercs can share one browser.

import { env } from "@renown/env/web";
import { DUTY_MAX_BANNERS, DUTY_MAX_REROLLS } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";

import { steamRequiredIn } from "@/lib/steam-required";

export interface StreakPocket {
	bannerPlanted: boolean;
	/** Squad Banners held, or null when the API is from before the banner. */
	banners: number | null;
	rerolls: number;
}

export type PocketStatus =
	| "loading"
	| "ready"
	/** 401: the session ran out. */
	| "signed-out"
	/** The card's Steam-required answer (lib/steam-required.ts). */
	| "no-steam"
	/** 404: an API from before daily duty. */
	| "missing"
	| "error"
	| "offline";

export type PlantResult = { ok: true } | { ok: false; reason: string };

const CARD_PATH = "/api/renown/daily-duty";
const BANNER_PATH = "/api/renown/daily-duty/banner";
/** While a banner is up, look again this often to see it fly. */
const PLANTED_POLL_MS = 60_000;
/** How long "Flown" stays on the pocket after the banner went up. */
const FLOWN_SHOWN_MS = 3 * 86_400_000;
/** With the account's id: when this device saw its banner up, and fly. */
const PLANTED_KEY = "renown:banner-planted:";
const FLOWN_KEY = "renown:banner-flown:";

function whole(value: unknown, max: number): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.min(Math.floor(value), max)
		: 0;
}

/** Reads the pocket out of a daily duty card. Null when it is not a card. */
export function parseStreakPocket(value: unknown): StreakPocket | null {
	if (!(value && typeof value === "object") || Array.isArray(value)) {
		return null;
	}
	const card = value as Record<string, unknown>;
	if (typeof card.streak !== "number" || typeof card.today !== "boolean") {
		return null;
	}
	return {
		bannerPlanted: card.bannerPlanted === true,
		banners:
			card.banners === undefined || card.banners === null
				? null
				: whole(card.banners, DUTY_MAX_BANNERS),
		rerolls: whole(card.rerolls, DUTY_MAX_REROLLS),
	};
}

/** The API's own words, when it sent a short readable line. */
async function said(response: Response): Promise<string | null> {
	const answer: unknown = await response.json().catch(() => null);
	if (!(answer && typeof answer === "object")) {
		return null;
	}
	const line =
		(answer as { error?: unknown; message?: unknown }).error ??
		(answer as { message?: unknown }).message;
	return typeof line === "string" && line.trim() && line.length < 160
		? line.trim()
		: null;
}

/** Card answers that are not a card, and what they mean. */
const CARD_REFUSALS: Readonly<Record<number, PocketStatus>> = {
	401: "signed-out",
	404: "missing",
};

/** Reads the card once: the pocket, or why there is none. */
async function readPocket(
	signal: AbortSignal
): Promise<{ pocket: StreakPocket | null; status: PocketStatus }> {
	try {
		const response = await fetch(
			new URL(CARD_PATH, env.NEXT_PUBLIC_SERVER_URL),
			{
				cache: "no-store",
				credentials: "include",
				signal,
			}
		);
		if (await steamRequiredIn(response)) {
			return { pocket: null, status: "no-steam" };
		}
		const refused = CARD_REFUSALS[response.status];
		if (refused) {
			return { pocket: null, status: refused };
		}
		const pocket = response.ok
			? parseStreakPocket(await response.json().catch(() => null))
			: null;
		return { pocket, status: pocket ? "ready" : "error" };
	} catch (error) {
		return {
			pocket: null,
			status: error instanceof TypeError ? "offline" : "error",
		};
	}
}

/** Why a plant was refused, in the merc's words. */
function plantRefusal(status: number, line: string | null): string {
	switch (status) {
		case 401:
			return "Sign in again to plant your banner.";
		case 403:
			return "Banners are planted from renown.tf only.";
		case 404:
			return "Squad Banners are not open on this server yet.";
		case 409:
			// None left, one up already, or no Steam: the API says which.
			return line ?? "That banner cannot go up now.";
		default:
			return "Mann Co. is not taking banners right now. Try again in a minute.";
	}
}

function readStore(key: string): number | null {
	try {
		const raw = window.localStorage.getItem(key);
		const at = raw ? Number(raw) : Number.NaN;
		return Number.isFinite(at) ? at : null;
	} catch {
		return null;
	}
}

function writeStore(key: string, at: number | null) {
	try {
		if (at === null) {
			window.localStorage.removeItem(key);
		} else {
			window.localStorage.setItem(key, String(at));
		}
	} catch {
		// Private mode: the pocket just cannot say the banner flew.
	}
}

/**
 * Notes a fresh answer against what this device saw of the same account
 * before. Returns when its last banner flew, if that was recently enough to
 * say so.
 */
export function noteBanner(
	userId: string,
	pocket: StreakPocket,
	now: number
): number | null {
	const plantedKey = PLANTED_KEY + userId;
	const flownKey = FLOWN_KEY + userId;
	if (pocket.bannerPlanted) {
		if (readStore(plantedKey) === null) {
			writeStore(plantedKey, now);
		}
		return null;
	}
	if (readStore(plantedKey) !== null) {
		// Seen planted, now down: the game server took it for a mission.
		writeStore(plantedKey, null);
		writeStore(flownKey, now);
		return now;
	}
	const flown = readStore(flownKey);
	if (flown !== null && now - flown > FLOWN_SHOWN_MS) {
		writeStore(flownKey, null);
		return null;
	}
	return flown;
}

/**
 * The signed-in merc's pocket. `refreshKey` changes when the card changes
 * (a punch can pay a banner or a reroll), so the pocket reads it again.
 * `userId` is null until the session has answered: nothing is noted then.
 */
export function useStreakPocket(
	refreshKey: string,
	userId: string | null
): {
	flownAt: number | null;
	plant: () => Promise<PlantResult>;
	planting: boolean;
	pocket: StreakPocket | null;
	refresh: () => void;
	status: PocketStatus;
} {
	const [pocket, setPocket] = useState<StreakPocket | null>(null);
	const [status, setStatus] = useState<PocketStatus>("loading");
	const [flownAt, setFlownAt] = useState<number | null>(null);
	const [planting, setPlanting] = useState(false);
	const [asked, setAsked] = useState(0);
	const plantingRef = useRef(false);

	const take = useCallback(
		(next: StreakPocket) => {
			setPocket(next);
			setStatus("ready");
			setFlownAt(userId ? noteBanner(userId, next, Date.now()) : null);
		},
		[userId]
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey and asked only trigger a new read
	useEffect(() => {
		const controller = new AbortController();
		readPocket(controller.signal)
			.then(({ pocket: next, status: answered }) => {
				if (controller.signal.aborted) {
					return;
				}
				if (next) {
					take(next);
				} else if (answered === "error" || answered === "offline") {
					// A bad answer after a good one keeps the good one on screen.
					setStatus((current) => (current === "ready" ? current : answered));
				} else {
					setStatus(answered);
				}
			})
			.catch(() => undefined);
		return () => controller.abort();
	}, [refreshKey, asked, take]);

	const refresh = useCallback(() => setAsked((count) => count + 1), []);

	// Back on the tab, or every minute while a banner is up: it may have
	// flown on a mission in the meantime.
	const planted = pocket?.bannerPlanted === true;
	useEffect(() => {
		const onShow = () => {
			if (document.visibilityState === "visible") {
				refresh();
			}
		};
		document.addEventListener("visibilitychange", onShow);
		const timer = planted
			? window.setInterval(() => {
					if (document.visibilityState === "visible") {
						refresh();
					}
				}, PLANTED_POLL_MS)
			: undefined;
		return () => {
			document.removeEventListener("visibilitychange", onShow);
			window.clearInterval(timer);
		};
	}, [planted, refresh]);

	const plant = useCallback(async (): Promise<PlantResult> => {
		if (plantingRef.current) {
			return { ok: false, reason: "Already planting." };
		}
		plantingRef.current = true;
		setPlanting(true);
		try {
			const response = await fetch(
				new URL(BANNER_PATH, env.NEXT_PUBLIC_SERVER_URL),
				{ credentials: "include", method: "POST" }
			);
			if (!response.ok) {
				const reason = plantRefusal(response.status, await said(response));
				if (response.status === 401) {
					setStatus("signed-out");
				} else if (response.status === 409) {
					// The card on screen is stale: read it again.
					refresh();
				}
				return { ok: false, reason };
			}
			const next = parseStreakPocket(await response.json().catch(() => null));
			// A fresh plant starts a fresh story: no old "Flown" under it.
			if (userId) {
				writeStore(FLOWN_KEY + userId, null);
				writeStore(PLANTED_KEY + userId, Date.now());
			}
			if (next) {
				take(next);
			} else {
				refresh();
			}
			return { ok: true };
		} catch {
			return { ok: false, reason: "No connection. Try again in a minute." };
		} finally {
			plantingRef.current = false;
			setPlanting(false);
		}
	}, [refresh, take, userId]);

	return { flownAt, plant, planting, pocket, refresh, status };
}
