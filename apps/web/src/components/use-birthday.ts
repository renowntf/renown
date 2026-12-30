"use client";

// The signed-in merc's birthday (see game-data birthdays.ts):
//   GET  /api/renown/birthday             the status
//   PUT  /api/renown/birthday             { month, day, show } sets it
//   POST /api/renown/birthday/open        opens this year's gift crate
//   POST /api/renown/birthday/cake        { steamId, wrap } sends a friend a
//                                         gift-wrapped slice
//   POST /api/renown/birthday/unwrap      { steamId } unwraps a friend's slice
// Every answer is the whole status again. The API checks the dates, the
// birthday week, the one-change-a-year rule and who counts as a friend; the
// site only asks. A malformed answer never reaches the screen. An account
// without Steam gets `steam` (lib/steam-required.ts) and is not asked again.

import { env } from "@renown/env/web";
import type {
	Birthday,
	BirthdayFriend,
	BirthdayStatus,
	CakeSlice,
	CakeWrap,
} from "@renown/game-data";
import {
	CAKE_SLICES,
	cleanBirthday,
	cleanCakeWrap,
	giftState,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { type SteamFeature, steamRequiredIn } from "@/lib/steam-required";

function isoOrNull(value: unknown): string | null {
	return typeof value === "string" && !Number.isNaN(Date.parse(value))
		? value
		: null;
}

function parseSlice(value: unknown): CakeSlice | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const slice = value as Record<string, unknown>;
	const at = isoOrNull(slice.at);
	if (!at || typeof slice.fromName !== "string") {
		return null;
	}
	const fromSteamId =
		typeof slice.fromSteamId === "string" ? slice.fromSteamId : null;
	return {
		at,
		fromName: slice.fromName.slice(0, 32),
		fromSteamId,
		unwrappedAt: isoOrNull(slice.unwrappedAt),
		// A parcel nobody can be asked to unwrap is shown as plain cake.
		wrap: fromSteamId ? cleanCakeWrap(slice.wrap) : null,
	};
}

function parseFriend(value: unknown): BirthdayFriend | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const friend = value as Record<string, unknown>;
	const birthday = cleanBirthday(friend.birthday);
	if (
		!birthday ||
		typeof friend.name !== "string" ||
		typeof friend.steamId !== "string"
	) {
		return null;
	}
	return {
		avatar: typeof friend.avatar === "string" ? friend.avatar : null,
		birthday,
		name: friend.name.slice(0, 32),
		sliceSent: friend.sliceSent === true,
		steamId: friend.steamId,
	};
}

export function parseBirthdayStatus(value: unknown): BirthdayStatus | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	if (!(Array.isArray(answer.cake) && Array.isArray(answer.friends))) {
		return null;
	}
	return {
		birthday: cleanBirthday(answer.birthday),
		boostUntil: isoOrNull(answer.boostUntil),
		cake: answer.cake
			.map(parseSlice)
			.filter((slice): slice is CakeSlice => slice !== null)
			.slice(0, CAKE_SLICES),
		celebrated:
			typeof answer.celebrated === "number" && answer.celebrated > 0
				? Math.floor(answer.celebrated)
				: 0,
		changeableAt: isoOrNull(answer.changeableAt),
		friends: answer.friends
			.map(parseFriend)
			.filter((friend): friend is BirthdayFriend => friend !== null),
		openedAt: isoOrNull(answer.openedAt),
		show: answer.show === true,
	};
}

const PATH = "/api/renown/birthday";

/**
 * Runs calls one after the other. Every answer is the whole status, so two
 * asked at once could land in the wrong order and bring old news back.
 */
export function takeTurns() {
	let last: Promise<unknown> = Promise.resolve();
	return <T>(call: () => Promise<T>): Promise<T> => {
		const turn = last.then(call, call);
		last = turn;
		return turn;
	};
}

interface BirthdayAnswer {
	status: BirthdayStatus | null;
	steam: SteamFeature | null;
}

async function readBirthday(): Promise<BirthdayAnswer> {
	const response = await fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		credentials: "include",
	});
	const steam = await steamRequiredIn(response);
	const status = parseBirthdayStatus(
		response.ok ? await response.json() : null
	);
	return { status, steam };
}

/**
 * One question for everyone who asks while it is on its way: Play's notice
 * and the tab marks both read the birthday as the page opens.
 */
export function shareInFlight<T>(ask: () => Promise<T>): () => Promise<T> {
	let onItsWay: Promise<T> | null = null;
	return () => {
		onItsWay ??= ask().finally(() => {
			onItsWay = null;
		});
		return onItsWay;
	};
}

const askBirthday = shareInFlight(readBirthday);

/** The status as it is after a write: never an answer asked for before it. */
const readStatus = async () => (await readBirthday()).status;

/** A call's answer: the new status, or what the API said against it. Without
 * its words, trying again may help. */
export type BirthdaySent =
	| { status: BirthdayStatus }
	| { refusal: string | null };

/** What an answer to a write means. Only a 409 is about the ask itself. */
export function birthdaySent(httpStatus: number, body: unknown): BirthdaySent {
	const status = httpStatus === 200 ? parseBirthdayStatus(body) : null;
	if (status) {
		return { status };
	}
	const said = (body as { error?: unknown } | null)?.error;
	return {
		refusal: httpStatus === 409 && typeof said === "string" ? said : null,
	};
}

/**
 * What can be done only once is checked when it failed: the answer may be
 * lost after the API did it, or another tab did it first. When one read of
 * the status says it is done, that status is the answer.
 */
async function doneAnyway(
	sent: BirthdaySent,
	read: () => Promise<BirthdayStatus | null>,
	done: (status: BirthdayStatus) => boolean
): Promise<BirthdaySent> {
	if ("status" in sent) {
		return sent;
	}
	const status = await read().catch(() => null);
	return status && done(status) ? { status } : sent;
}

/** The answer to opening the crate, which opens once a year. */
export const openedAnyway = (
	sent: BirthdaySent,
	read: () => Promise<BirthdayStatus | null>,
	now: Date = new Date()
): Promise<BirthdaySent> =>
	doneAnyway(sent, read, (status) => giftState(status, now) === "opened");

/** The answer to sending a friend a slice, which goes once a birthday. */
export const sliceSentAnyway = (
	sent: BirthdaySent,
	read: () => Promise<BirthdayStatus | null>,
	steamId: string
): Promise<BirthdaySent> =>
	doneAnyway(sent, read, (status) =>
		status.friends.some(
			(friend) => friend.steamId === steamId && friend.sliceSent
		)
	);

/** True when the API did it. */
async function worked(sent: Promise<BirthdaySent>): Promise<boolean> {
	return "status" in (await sent);
}

async function send(
	path: string,
	method: "POST" | "PUT",
	body?: unknown
): Promise<BirthdaySent> {
	try {
		const response = await fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
			body: body === undefined ? undefined : JSON.stringify(body),
			credentials: "include",
			headers: { "content-type": "application/json" },
			method,
		});
		return birthdaySent(
			response.status,
			await response.json().catch(() => null)
		);
	} catch {
		return { refusal: null };
	}
}

/**
 * Where the Gifts page stands: signed out, asking, the status is here, the
 * account has no Steam, or the API did not answer. Nothing is "not open".
 */
export type BirthdayPhase = "failed" | "guest" | "loading" | "ready" | "steam";

export function birthdayPhase(state: {
	authenticated: boolean;
	failed: boolean;
	status: BirthdayStatus | null;
	steam: SteamFeature | null;
}): BirthdayPhase {
	if (!state.authenticated) {
		return "guest";
	}
	if (state.steam) {
		return "steam";
	}
	if (state.status) {
		return "ready";
	}
	return state.failed ? "failed" : "loading";
}

export interface BirthdayState {
	/** A save, a crate or a slice is on its way. Unwrapping does not count:
	 *  only the parcel being opened waits (birthday-view-cake.tsx). */
	busy: boolean;
	/** Sends a friend a slice of cake in the paper picked. */
	giveSlice: (steamId: string, wrap: CakeWrap) => Promise<BirthdaySent>;
	/** Opens this year's crate. */
	open: () => Promise<boolean>;
	phase: BirthdayPhase;
	/** Asks for the status again after a failed answer. */
	retry: () => void;
	/** Sets the birthday and whether the date shows on the profile. */
	save: (birthday: Birthday, show: boolean) => Promise<boolean>;
	/** Null: signed out, loading, no Steam, or the API did not answer. */
	status: BirthdayStatus | null;
	/** Unwraps the slice a friend sent, by the friend's Steam id. */
	unwrap: (fromSteamId: string) => Promise<boolean>;
	/** Set when the account has no Steam: birthdays live on the Steam account. */
	steam: SteamFeature | null;
}

export function useBirthday(authenticated: boolean): BirthdayState {
	const [status, setStatus] = useState<BirthdayStatus | null>(null);
	const [steam, setSteam] = useState<SteamFeature | null>(null);
	const [busy, setBusy] = useState(false);
	const [inTurn] = useState(takeTurns);
	const [failed, setFailed] = useState(false);
	const [asked, setAsked] = useState(0);
	const retry = useCallback(() => setAsked((value) => value + 1), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: asked asks again
	useEffect(() => {
		setFailed(false);
		if (!authenticated) {
			setStatus(null);
			setSteam(null);
			return;
		}
		let gone = false;
		askBirthday()
			.then((answer) => {
				if (gone) {
					return;
				}
				setSteam(answer.steam);
				setStatus(answer.status);
				setFailed(!(answer.steam || answer.status));
			})
			.catch(() => {
				if (!gone) {
					setFailed(true);
				}
			});
		return () => {
			gone = true;
		};
	}, [authenticated, asked]);

	const ask = useCallback(
		async (call: () => Promise<BirthdaySent>) => {
			const sent = await inTurn(call);
			if ("status" in sent) {
				setStatus(sent.status);
			}
			return sent;
		},
		[inTurn]
	);

	const run = useCallback(
		async (call: () => Promise<BirthdaySent>) => {
			setBusy(true);
			const sent = await ask(call);
			setBusy(false);
			return sent;
		},
		[ask]
	);

	return {
		busy,
		giveSlice: (steamId, wrap) =>
			run(async () =>
				sliceSentAnyway(
					await send(`${PATH}/cake`, "POST", { steamId, wrap }),
					readStatus,
					steamId
				)
			),
		open: () =>
			worked(
				run(async () =>
					openedAnyway(await send(`${PATH}/open`, "POST"), readStatus)
				)
			),
		phase: birthdayPhase({ authenticated, failed, status, steam }),
		retry,
		save: (birthday, show) =>
			worked(run(() => send(PATH, "PUT", { ...birthday, show }))),
		status,
		steam,
		unwrap: (fromSteamId) =>
			worked(
				ask(() => send(`${PATH}/unwrap`, "POST", { steamId: fromSteamId }))
			),
	};
}
