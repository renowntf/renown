"use client";

// Before the servers open, Renown takes sign-ups only. This asks the API
// whether this visitor may play yet, and puts a signed-in account on the list
// (its "enlistment"). Play stays shut until the API says it is open: an
// unreachable or older API never opens it.

import { env } from "@renown/env/web";
import { useCallback, useContext, useEffect, useRef, useState } from "react";

import { OFFLINE } from "../lib/offline";

import { ENLISTMENT_PATH, parseGateAnswer } from "./parse-play-seed";
import { PlaySeed } from "./play-seed";

export const ENLIST_REGIONS = [
	{ id: "na", label: "North America" },
	{ id: "sa", label: "South America" },
	{ id: "eu", label: "Europe" },
	{ id: "mea", label: "Middle East and Africa" },
	{ id: "asia", label: "Asia" },
	{ id: "oce", label: "Oceania" },
] as const;
export type EnlistRegion = (typeof ENLIST_REGIONS)[number]["id"];

/** A player's own place on the list. */
export type Enlistment = {
	/** Set only when the player asked to be told about the opening. */
	email: string | null;
	enlistedAt: string;
	number: number;
	region: EnlistRegion | null;
	/** False for an email-only account, which cannot join a game server. */
	steam: boolean;
};

export type EnlistChanges = {
	email?: string | null;
	/** The call-up code of the friend who sent the link, on the first enlist. */
	referredBy?: string;
	region?: EnlistRegion | null;
};

const CALL_UP_KEY = "renown:called-up-by";
const CALL_UP_CODE = /^[A-Za-z0-9-]{3,32}$/;

/** Keeps a call-up name or code until the visitor enlists. True when kept. */
export function keepCallUp(code: string): boolean {
	if (!CALL_UP_CODE.test(code)) {
		return false;
	}
	try {
		localStorage.setItem(CALL_UP_KEY, code);
		return true;
	} catch {
		// No storage: the friend just gets no credit.
		return false;
	}
}

/** Keeps the code of an older call-up link (?by=CODE). True when there was
 *  one, so the page can take it off the address. */
export function rememberCallUp(search: string): boolean {
	const by = new URLSearchParams(search).get("by");
	if (!by) {
		return false;
	}
	keepCallUp(by);
	return true;
}

function calledUpBy(): string | null {
	try {
		const by = localStorage.getItem(CALL_UP_KEY);
		return by && CALL_UP_CODE.test(by) ? by : null;
	} catch {
		return null;
	}
}

export type EnlistmentState = {
	me: Enlistment | null;
	/** True only once the API said this visitor may play. While this browser's
	 * own answer is on its way, what it told the server that drew the page. */
	open: boolean;
	/** How many accounts have enlisted, or null while unknown. */
	recruits: number | null;
	/** Saves a region or a notice address. Resolves to false when it failed. */
	save: (changes: EnlistChanges) => Promise<boolean>;
	saving: boolean;
	status: "error" | "loading" | "ready";
};

/** The play gate alone: whether the API has answered and whether it said
 *  this visitor may play (`open`, the one status source, R-09). */
export type PlayGate = Pick<EnlistmentState, "open" | "status">;

type Answer = { me: Enlistment | null; open: boolean; recruits: number };

function isRegion(value: unknown): value is EnlistRegion {
	return ENLIST_REGIONS.some((region) => region.id === value);
}

function parseAnswer(value: unknown): Answer | null {
	const gate = parseGateAnswer(value);
	if (!gate) {
		return null;
	}
	const { me } = value as { me?: Record<string, unknown> | null };
	return {
		me:
			me && typeof me.number === "number" && typeof me.enlistedAt === "string"
				? {
						email: typeof me.email === "string" ? me.email : null,
						enlistedAt: me.enlistedAt,
						number: me.number,
						region: isRegion(me.region) ? me.region : null,
						steam: me.steam === true,
					}
				: null,
		open: gate.open,
		recruits: gate.recruits,
	};
}

async function ask(changes?: EnlistChanges, signal?: AbortSignal) {
	const response = await fetch(
		new URL(ENLISTMENT_PATH, env.NEXT_PUBLIC_SERVER_URL),
		{
			cache: "no-store",
			credentials: "include",
			signal,
			...(changes
				? {
						body: JSON.stringify(changes),
						headers: { "Content-Type": "application/json" },
						method: "POST",
					}
				: {}),
		}
	);
	return response.ok ? parseAnswer(await response.json()) : null;
}

/** What to say when the save of a region or a notice address failed. Only an
 * address on the form can be at fault, and only when Renown was reached. */
export function saveProblem(online: boolean, email: string | null): string {
	if (!online) {
		return OFFLINE;
	}
	return email
		? "Could not save. Check the email address, or try again in a minute."
		: "Could not save. Try again in a minute.";
}

/** "No. 0042": the place on the list, the way a form prints it. */
export function recruitNumber(number: number): string {
	return `No. ${String(number).padStart(4, "0")}`;
}

/**
 * The play gate and this visitor's enlistment.
 *
 * @param userId The signed-in account, or null for a guest.
 * @param ready False while the session is still being checked or there is no
 *   network: nothing is asked until it is true.
 * @param onEnlisted Called once when this visit put the account on the list.
 */
export function useEnlistment(
	userId: string | null,
	ready: boolean,
	onEnlisted?: (enlistment: Enlistment) => void
): EnlistmentState {
	const [answer, setAnswer] = useState<Answer | null>(null);
	const [status, setStatus] = useState<EnlistmentState["status"]>("loading");
	const [saving, setSaving] = useState(false);
	// The answer the server read for this page (play-seed.tsx) stands in until
	// the first ask ends. A failed ask shuts play, as ever.
	const seed = useContext(PlaySeed)?.gate ?? null;
	const known = answer ?? (status === "loading" ? seed : null);
	const announce = useRef(onEnlisted);
	announce.current = onEnlisted;

	useEffect(() => {
		if (!ready) {
			return;
		}
		const controller = new AbortController();
		async function load() {
			try {
				let next = await ask(undefined, controller.signal);
				// A signed-in account that is not on the list yet joins it now:
				// signing up is what registers the interest.
				if (next && userId && !next.me && !next.open) {
					// A friend's call-up link (/enlist?by=CODE) credits them.
					const by = calledUpBy();
					const enlisted = await ask(
						by ? { referredBy: by } : {},
						controller.signal
					);
					if (enlisted?.me) {
						next = enlisted;
						announce.current?.(enlisted.me);
					}
				}
				if (controller.signal.aborted) {
					return;
				}
				setAnswer(next);
				setStatus(next ? "ready" : "error");
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setStatus("error");
			}
		}
		void load();
		return () => controller.abort();
	}, [userId, ready]);

	const save = useCallback(async (changes: EnlistChanges) => {
		setSaving(true);
		try {
			const next = await ask(changes);
			if (!next?.me) {
				return false;
			}
			setAnswer(next);
			setStatus("ready");
			return true;
		} catch {
			return false;
		} finally {
			setSaving(false);
		}
	}, []);

	return {
		me: userId ? (answer?.me ?? null) : null,
		open: known?.open === true,
		recruits: known?.recruits ?? null,
		save,
		saving,
		status,
	};
}
