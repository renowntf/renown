"use client";

// Parties and the mission queue, as the site talks to the API about them.
// The party answer is asked for every 4 seconds while something is going on
// (other members, invites, a queue) and every 15 seconds otherwise, never
// while the tab is hidden. Every action answers the whole party, so the
// screen takes the answer as it is. The rules of what a pick queues live in
// `resolveSelection` of @renown/game-data, not here.

import { env } from "@renown/env/web";
import type {
	FriendsAnswer,
	PartyStatus,
	QueueSelection,
} from "@renown/game-data";
import { ANY_MISSION } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
	PARTY_POLL_BUSY_MS,
	parseFriendsAnswer,
	parsePartyStatus,
	partyCodeFromSearch,
	partyInviteUrl,
	partyPollDelay,
	partySelection,
	searchWithoutParty,
} from "./party-view";
import { playSound } from "./sound";

/** An API from before parties answers 404. Ask again only much later. */
const PARTY_MISSING_MS = 5 * 60_000;
/** The friends list is asked for at most this often while it is open. */
const FRIENDS_MS = 60_000;
/** Checkbox changes are saved together after this pause. */
const SELECTION_SAVE_MS = 350;
/** Where an invite link waits while a guest signs in with Steam. */
const LINK_STORAGE_KEY = "renown.party-link";

export type PartyAvailability =
	/** Not asked yet, or the session is still being checked. */
	| "loading"
	/** Signed out. */
	| "guest"
	/** Signed in with an account that has no Steam. */
	| "no-steam"
	| "ready"
	/** The API has no parties (an older API) or could not be reached. */
	| "unavailable";

export type PartyPanel = "friends" | "picker" | null;

export type PartyTarget = { code: string } | { partyId: string };

export interface PartyFriends {
	answer: FriendsAnswer | null;
	/** Asks Steam again now, for the "try again" button. */
	reload: () => void;
	status: "error" | "idle" | "loading" | "ready";
}

export interface PartyState {
	/** Answers the invite link: join that party, or forget the link. */
	answerLink: (accept: boolean) => Promise<void>;
	availability: PartyAvailability;
	/** True while the action with this key is on its way. */
	busy: (key: string) => boolean;
	/** Cancels the queue for the whole party. */
	cancelQueue: () => Promise<boolean>;
	/** Copies the invite link, making a party of one first when needed. */
	copyInviteLink: () => Promise<string | null>;
	decline: (partyId: string) => Promise<boolean>;
	friends: PartyFriends;
	invite: (steamId: string, displayName: string) => Promise<boolean>;
	join: (target: PartyTarget) => Promise<boolean>;
	kick: (steamId: string) => Promise<boolean>;
	leave: () => Promise<boolean>;
	/** The code of an invite link this visit came with, waiting for a yes. */
	linkCode: string | null;
	openPanel: (panel: PartyPanel) => void;
	panel: PartyPanel;
	promote: (steamId: string) => Promise<boolean>;
	/** Starts the queue with the saved missions. Leader only. */
	queue: () => Promise<boolean>;
	/** The missions picked, with a change on screen before the API has it. */
	selection: QueueSelection;
	/** Sends a friend the invite link through Steam chat. */
	sendLink: (steamId: string) => Promise<void>;
	/** Picks missions. Saved after a short pause, so a run of clicks is one save. */
	setSelection: (selection: QueueSelection) => void;
	status: PartyStatus | null;
}

type Answer =
	| { kind: "status"; status: PartyStatus }
	| { error: string; httpStatus: number; kind: "refused" };

const FALLBACK_ERROR = "The party desk did not answer. Try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function ask(
	path: string,
	body?: unknown,
	signal?: AbortSignal
): Promise<Answer> {
	const response = await fetch(
		new URL(`/api/renown/party${path}`, env.NEXT_PUBLIC_SERVER_URL),
		{
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			credentials: "include",
			headers:
				body === undefined ? undefined : { "Content-Type": "application/json" },
			method: body === undefined ? "GET" : "POST",
			signal,
		}
	);
	const answer: unknown = await response.json().catch(() => null);
	if (response.ok) {
		const status = parsePartyStatus(answer);
		if (status) {
			return { kind: "status", status };
		}
		return { error: FALLBACK_ERROR, httpStatus: 502, kind: "refused" };
	}
	return {
		error:
			isRecord(answer) &&
			typeof answer.error === "string" &&
			answer.error.trim() &&
			response.status !== 404
				? answer.error
				: FALLBACK_ERROR,
		httpStatus: response.status,
		kind: "refused",
	};
}

function readStoredLink(): string | null {
	try {
		return window.sessionStorage.getItem(LINK_STORAGE_KEY);
	} catch {
		return null;
	}
}

function storeLink(code: string | null) {
	try {
		if (code) {
			window.sessionStorage.setItem(LINK_STORAGE_KEY, code);
		} else {
			window.sessionStorage.removeItem(LINK_STORAGE_KEY);
		}
	} catch {
		// Private windows can refuse storage. The link in the address bar stays.
	}
}

function dropLinkFromAddress() {
	const { hash, pathname, search } = window.location;
	const rest = searchWithoutParty(search);
	if (rest !== search) {
		window.history.replaceState(
			window.history.state,
			"",
			`${pathname}${rest}${hash}`
		);
	}
}

async function copyText(value: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(value);
		return true;
	} catch {
		return false;
	}
}

function refusal(error: unknown): string {
	return error instanceof TypeError
		? "Could not reach the party desk. Check your connection."
		: FALLBACK_ERROR;
}

/**
 * The signed-in player's party, invites and queue.
 *
 * @param userId The signed-in account, or null for a guest.
 * @param ready False while the session is checked or there is no network:
 *   nothing is asked until it is true.
 */
export function useParty(userId: string | null, ready: boolean): PartyState {
	const [status, setStatus] = useState<PartyStatus | null>(null);
	const [availability, setAvailability] =
		useState<PartyAvailability>("loading");
	const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(
		() => new Set()
	);
	const [panel, setPanel] = useState<PartyPanel>(null);
	const [tick, setTick] = useState(0);
	const enabled = ready && userId !== null;

	/* ---------- The party answer, polled ---------- */

	const fast = partyPollDelay(status) === PARTY_POLL_BUSY_MS;
	// biome-ignore lint/correctness/useExhaustiveDependencies: tick asks again
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		let timer: number | undefined;
		async function load() {
			window.clearTimeout(timer);
			if (document.visibilityState === "hidden") {
				return;
			}
			let wait = fast ? PARTY_POLL_BUSY_MS : partyPollDelay(null);
			try {
				const answer = await ask("", undefined, controller.signal);
				if (answer.kind === "status") {
					setStatus(answer.status);
					setAvailability("ready");
					wait = partyPollDelay(answer.status);
				} else if (answer.httpStatus === 401) {
					setStatus(null);
					setAvailability("guest");
				} else if (answer.httpStatus === 409) {
					setStatus(null);
					setAvailability("no-steam");
					wait = PARTY_MISSING_MS;
				} else if (answer.httpStatus === 404) {
					setStatus(null);
					setAvailability("unavailable");
					wait = PARTY_MISSING_MS;
				} else {
					// A failed poll keeps the last party on screen.
					setAvailability((current) =>
						current === "ready" ? current : "unavailable"
					);
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				setAvailability((current) =>
					current === "ready" ? current : "unavailable"
				);
			}
			timer = window.setTimeout(load, wait);
		}
		void load();
		document.addEventListener("visibilitychange", load);
		return () => {
			controller.abort();
			window.clearTimeout(timer);
			document.removeEventListener("visibilitychange", load);
		};
	}, [enabled, fast, tick]);

	// Signing out forgets the party at once.
	useEffect(() => {
		if (ready && userId === null) {
			setStatus(null);
			setAvailability("guest");
			setPanel(null);
		}
	}, [ready, userId]);

	/* ---------- Actions ---------- */

	const setBusy = useCallback((key: string, on: boolean) => {
		setBusyKeys((current) => {
			const next = new Set(current);
			if (on) {
				next.add(key);
			} else {
				next.delete(key);
			}
			return next;
		});
	}, []);

	/** Sends one action. The answer replaces the party; a refusal is a toast. */
	const run = useCallback(
		async (key: string, path: string, body: unknown): Promise<boolean> => {
			setBusy(key, true);
			try {
				const answer = await ask(path, body);
				if (answer.kind === "status") {
					setStatus(answer.status);
					setAvailability("ready");
					return true;
				}
				playSound("error");
				toast.error(answer.error);
				return false;
			} catch (error) {
				playSound("error");
				toast.error(refusal(error));
				return false;
			} finally {
				setBusy(key, false);
			}
		},
		[setBusy]
	);

	/* ---------- The mission pick, saved after a pause ---------- */

	const [draft, setDraft] = useState<QueueSelection | null>(null);
	const pendingSave = useRef<{
		selection: QueueSelection;
		timer: number;
	} | null>(null);

	const saveSelection = useCallback(
		async (selection: QueueSelection) => {
			await run("selection", "/selection", {
				entryIds: selection.entryIds,
				pick: selection.pick,
			});
			// A newer pick made while this one was saving stays on screen.
			setDraft((current) => (current === selection ? null : current));
		},
		[run]
	);

	const flushSelection = useCallback(async () => {
		const pending = pendingSave.current;
		if (!pending) {
			return;
		}
		window.clearTimeout(pending.timer);
		pendingSave.current = null;
		await saveSelection(pending.selection);
	}, [saveSelection]);

	const setSelection = useCallback(
		(selection: QueueSelection) => {
			setDraft(selection);
			if (pendingSave.current) {
				window.clearTimeout(pendingSave.current.timer);
			}
			pendingSave.current = {
				selection,
				timer: window.setTimeout(() => {
					void flushSelection();
				}, SELECTION_SAVE_MS),
			};
		},
		[flushSelection]
	);

	useEffect(
		() => () => {
			if (pendingSave.current) {
				window.clearTimeout(pendingSave.current.timer);
			}
		},
		[]
	);

	/* ---------- Invite links ---------- */

	const ensureCode = useCallback(async (): Promise<string | null> => {
		if (status?.party?.code) {
			return status.party.code;
		}
		setBusy("create", true);
		try {
			const answer = await ask("/create", {});
			if (answer.kind === "status") {
				setStatus(answer.status);
				return answer.status.party?.code || null;
			}
			playSound("error");
			toast.error(answer.error);
			return null;
		} catch (error) {
			playSound("error");
			toast.error(refusal(error));
			return null;
		} finally {
			setBusy("create", false);
		}
	}, [status, setBusy]);

	const copyInviteLink = useCallback(async () => {
		const code = await ensureCode();
		if (!code) {
			return null;
		}
		const link = partyInviteUrl(code, window.location.origin);
		if (await copyText(link)) {
			playSound("item-paper");
			toast.success("Invite link copied");
		} else {
			toast(`Copy this invite link: ${link}`, { duration: 20_000 });
		}
		return link;
	}, [ensureCode]);

	const sendLink = useCallback(
		async (steamId: string) => {
			if (await copyInviteLink()) {
				toast("Paste the link in the Steam chat that opens", {
					duration: 10_000,
				});
				window.location.href = `steam://friends/message/${steamId}`;
			}
		},
		[copyInviteLink]
	);

	/* ---------- ?party=CODE ---------- */

	const [linkCode, setLinkCode] = useState<string | null>(null);
	useEffect(() => {
		const fromAddress = partyCodeFromSearch(window.location.search);
		if (fromAddress) {
			// Kept through a Steam sign-in, which comes back without it.
			storeLink(fromAddress);
		}
		setLinkCode(fromAddress ?? readStoredLink());
	}, []);

	// A player who can answer the link no longer needs it in the address.
	// A guest keeps it, so a reload still shows the invite.
	const party = status?.party ?? null;
	useEffect(() => {
		if (!linkCode || availability !== "ready") {
			return;
		}
		dropLinkFromAddress();
		if (party?.code === linkCode) {
			// Already in that party: nothing to ask.
			storeLink(null);
			setLinkCode(null);
		}
	}, [linkCode, availability, party]);

	const join = useCallback(
		async (target: PartyTarget) => {
			const key = "code" in target ? "join-link" : `join:${target.partyId}`;
			const joined = await run(key, "/join", target);
			if (joined) {
				playSound("join");
				toast.success("You joined the party");
			}
			return joined;
		},
		[run]
	);

	const answerLink = useCallback(
		async (accept: boolean) => {
			const code = linkCode;
			if (accept && code) {
				await join({ code });
			}
			storeLink(null);
			setLinkCode(null);
			dropLinkFromAddress();
		},
		[join, linkCode]
	);

	/* ---------- Friends ---------- */

	const [friendsAnswer, setFriendsAnswer] = useState<FriendsAnswer | null>(
		null
	);
	const [friendsStatus, setFriendsStatus] =
		useState<PartyFriends["status"]>("idle");
	const friendsAt = useRef(0);
	const [friendsTick, setFriendsTick] = useState(0);
	const friendsOpen = panel === "friends" && enabled;

	// biome-ignore lint/correctness/useExhaustiveDependencies: friendsTick asks again
	useEffect(() => {
		if (!friendsOpen) {
			return;
		}
		const controller = new AbortController();
		async function load() {
			setFriendsStatus((current) =>
				current === "ready" ? current : "loading"
			);
			try {
				const response = await fetch(
					new URL("/api/renown/friends", env.NEXT_PUBLIC_SERVER_URL),
					{
						cache: "no-store",
						credentials: "include",
						signal: controller.signal,
					}
				);
				const answer = response.ok
					? parseFriendsAnswer(await response.json().catch(() => null))
					: null;
				friendsAt.current = Date.now();
				if (answer) {
					setFriendsAnswer(answer);
					setFriendsStatus("ready");
				} else {
					setFriendsStatus("error");
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				friendsAt.current = Date.now();
				setFriendsStatus("error");
			}
		}
		// Opening the panel again within a minute shows the list from before.
		// Its Invite buttons follow the party answer, which is newer.
		const age = Date.now() - friendsAt.current;
		if (friendsTick > 0 || age >= FRIENDS_MS) {
			void load();
		}
		const interval = window.setInterval(() => {
			if (document.visibilityState !== "hidden") {
				void load();
			}
		}, FRIENDS_MS);
		return () => {
			controller.abort();
			window.clearInterval(interval);
		};
	}, [friendsOpen, friendsTick]);

	/* ---------- The rest of the actions ---------- */

	const busy = useCallback((key: string) => busyKeys.has(key), [busyKeys]);

	const queue = useCallback(async () => {
		await flushSelection();
		const started = await run("queue", "/queue", {});
		if (started) {
			playSound("queue");
		}
		return started;
	}, [flushSelection, run]);

	const signedIn = enabled ? availability : ready ? "guest" : "loading";

	return {
		answerLink,
		availability: signedIn,
		busy,
		cancelQueue: () => run("queue-leave", "/queue/leave", {}),
		copyInviteLink,
		decline: (partyId) => run(`decline:${partyId}`, "/decline", { partyId }),
		friends: {
			answer: friendsAnswer,
			reload: () => setFriendsTick((value) => value + 1),
			status: friendsStatus,
		},
		invite: async (steamId, displayName) => {
			const sent = await run(`invite:${steamId}`, "/invite", { steamId });
			if (sent) {
				playSound("item-paper");
				toast.success(`Invite sent to ${displayName}`);
			}
			return sent;
		},
		join,
		kick: (steamId) => run(`kick:${steamId}`, "/kick", { steamId }),
		leave: async () => {
			const left = await run("leave", "/leave", {});
			if (left) {
				setPanel(null);
				toast.success("You left the party");
			}
			return left;
		},
		linkCode,
		openPanel: setPanel,
		panel: enabled ? panel : null,
		promote: (steamId) => run(`promote:${steamId}`, "/promote", { steamId }),
		queue,
		selection: draft ?? (status ? partySelection(status) : ANY_MISSION),
		sendLink,
		setSelection,
		status: enabled ? status : null,
	};
}
