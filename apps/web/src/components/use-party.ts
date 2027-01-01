"use client";

// Parties and the mission queue, as the site talks to the API about them.
// The party answer is asked for every 4 seconds while something is going on
// (other members, invites, a queue) and every 15 seconds otherwise. A hidden
// tab asks only while its merc is in the queue or in a party with others.
// Every action answers the whole party, so the screen takes the answer as it
// is, unless it shows a newer one (newerParty). An action without an answer
// is not sent again: the party is asked for, as it may have worked. The rules
// of what a pick queues live in `resolveSelection` of @renown/game-data, not
// here.

import type { PartyStatus, QueueSelection } from "@renown/game-data";
import { ANY_MISSION } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
	answerStoredLink,
	copyText,
	dropLinkFromAddress,
	readStoredLink,
	storeLink,
} from "./party-link-store";
import { newerParty } from "./party-poll-rules";
import {
	askPartyDesk,
	mayHaveWorked,
	type PartyAnswer,
	partyRefusal,
} from "./party-request";
import {
	partyCodeFromInput,
	partyCodeFromSearch,
	partyInviteUrl,
	partySelection,
} from "./party-roster";
import type {
	PartyAvailability,
	PartyPanel,
	PartyState,
	PartyTarget,
} from "./party-state";
import { playSound } from "./sound";
import { usePartyFriends } from "./use-party-friends";
import { usePartyPoll } from "./use-party-poll";
import { usePartySelection } from "./use-party-selection";
import { regionPingsNow } from "./use-region-ping";

export type {
	PartyAvailability,
	PartyFriends,
	PartyPanel,
	PartyState,
	PartyTarget,
} from "./party-state";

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
	const enabled = ready && userId !== null;

	const askNow = usePartyPoll(enabled, status, setStatus, setAvailability);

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

	/**
	 * Sends one action. The answer comes back; a new party replaces the one on
	 * screen and a refusal is a toast. No answer at all is a refusal with
	 * status 0.
	 */
	const send = useCallback(
		async (key: string, path: string, body: unknown): Promise<PartyAnswer> => {
			setBusy(key, true);
			try {
				const answer = await askPartyDesk(path, body);
				if (answer.kind === "status") {
					const next = answer.status;
					setStatus((current) => newerParty(current, next));
					setAvailability("ready");
				} else {
					playSound("error");
					toast.error(answer.error);
					if (mayHaveWorked(answer.httpStatus)) {
						askNow();
					}
				}
				return answer;
			} catch (caught) {
				const error = partyRefusal(caught);
				playSound("error");
				toast.error(error);
				askNow();
				return { error, httpStatus: 0, kind: "refused" };
			} finally {
				setBusy(key, false);
			}
		},
		[askNow, setBusy]
	);

	/** `send`, answering the new party, or null when it was refused. */
	const request = useCallback(
		async (
			key: string,
			path: string,
			body: unknown
		): Promise<PartyStatus | null> => {
			const answer = await send(key, path, body);
			return answer.kind === "status" ? answer.status : null;
		},
		[send]
	);

	/** `request`, answering whether the API took the action. */
	const run = useCallback(
		async (key: string, path: string, body: unknown): Promise<boolean> =>
			(await request(key, path, body)) !== null,
		[request]
	);

	/* ---------- The mission pick, saved after a pause ---------- */

	const saveSelection = useCallback(
		(selection: QueueSelection) =>
			run("selection", "/selection", {
				entryIds: selection.entryIds,
				pick: selection.pick,
			}),
		[run]
	);
	const { draft, flushSelection, setSelection } =
		usePartySelection(saveSelection);

	/* ---------- Invite links ---------- */

	const ensureCode = useCallback(async (): Promise<string | null> => {
		if (status?.party?.code) {
			return status.party.code;
		}
		const created = await request("create", "/create", {});
		return created?.party?.code || null;
	}, [status, request]);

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

	const copyCode = useCallback(async () => {
		const code = await ensureCode();
		if (!code) {
			return false;
		}
		if (await copyText(code)) {
			playSound("item-paper");
			return true;
		}
		toast(`Your party code: ${code}`, { duration: 20_000 });
		return false;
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

	/** Joins the party of a typed code or a pasted invite link. The refusal
	 * comes back as words for the box, not a toast. */
	const joinByCode = useCallback(
		async (typed: string): Promise<string | null> => {
			const code = partyCodeFromInput(typed);
			if (!code) {
				return "A party code is 8 letters and numbers, or paste the whole invite link.";
			}
			setBusy("join-code", true);
			try {
				const answer = await askPartyDesk("/join", { code });
				if (answer.kind !== "status") {
					playSound("error");
					if (mayHaveWorked(answer.httpStatus)) {
						askNow();
					}
					return answer.error;
				}
				const next = answer.status;
				setStatus((current) => newerParty(current, next));
				setAvailability("ready");
				setPanel(null);
				playSound("join");
				toast.success("You joined the party");
				return null;
			} catch (error) {
				playSound("error");
				askNow();
				return partyRefusal(error);
			} finally {
				setBusy("join-code", false);
			}
		},
		[askNow, setBusy]
	);

	const answerLink = useCallback(
		async (accept: boolean) => {
			const code = linkCode;
			const done = await answerStoredLink(
				accept && code
					? async () => {
							const answer = await send("join-link", "/join", { code });
							if (answer.kind === "status") {
								playSound("join");
								toast.success("You joined the party");
							}
							return answer;
						}
					: null
			);
			if (done) {
				setLinkCode(null);
			}
		},
		[linkCode, send]
	);

	/* ---------- Friends ---------- */

	const friends = usePartyFriends(panel !== null && enabled);

	/* ---------- The rest of the actions ---------- */

	const busy = useCallback((key: string) => busyKeys.has(key), [busyKeys]);

	const queue = useCallback(async () => {
		// A refused pick was already said in a toast; queueing on the older
		// pick the API still has would start a queue nobody picked.
		if (!(await flushSelection())) {
			return false;
		}
		// The leader's latest pings come with the start (use-party-pings.ts).
		const started = await run("queue", "/queue", { pings: regionPingsNow() });
		if (started) {
			playSound("queue");
		}
		return started;
	}, [flushSelection, run]);

	const signedIn = enabled ? availability : ready ? "guest" : "loading";

	return {
		answerLink,
		answerRequest: (steamId, accept) =>
			run(`request:${steamId}`, "/request", { accept, steamId }),
		availability: signedIn,
		busy,
		cancelQueue: () => run("queue-leave", "/queue/leave", {}),
		copyCode,
		copyInviteLink,
		decline: (partyId) => run(`decline:${partyId}`, "/decline", { partyId }),
		friends,
		invite: async (steamId, displayName) => {
			const sent = await run(`invite:${steamId}`, "/invite", { steamId });
			if (sent) {
				playSound("item-paper");
				toast.success(`Invite sent to ${displayName}`);
			}
			return sent;
		},
		join,
		joinByCode,
		joinFriend: async (steamId, displayName) => {
			const answer = await request(`join-friend:${steamId}`, "/join", {
				friend: steamId,
			});
			if (!answer) {
				return false;
			}
			// The friends list may be a minute old: only the party that came
			// back says whether the friend's leader has to answer first.
			const joined =
				answer.party?.members.some((member) => member.steamId === steamId) ===
				true;
			playSound(joined ? "join" : "item-paper");
			toast.success(
				joined
					? `You joined ${displayName}'s party`
					: `Asked to join ${displayName}'s party`
			);
			friends.reload();
			return true;
		},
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
		pickClass: (playerClass) => run("class", "/class", { playerClass }),
		promote: (steamId) => run(`promote:${steamId}`, "/promote", { steamId }),
		queue,
		selection: draft ?? (status ? partySelection(status) : ANY_MISSION),
		sendLink,
		setReady: async (on) => {
			const saved = await run("ready", "/ready", { ready: on });
			if (saved && on) {
				playSound("item-paper");
			}
			return saved;
		},
		setSelection,
		status: enabled ? status : null,
		want: (entryId, on) =>
			run(`want:${entryId}`, "/want", { entryId, want: on }),
		withdraw: (steamId) =>
			run(`kick:${steamId}`, "/kick", { invite: true, steamId }),
	};
}
