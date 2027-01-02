"use client";

// The data every portal screen reads: the portal snapshot, the leaderboards,
// the signed-in profile and the live server list, with the copy saved on this
// device shown first and whenever there is no network.

import { env } from "@renown/env/web";
import {
	getPortalSnapshot,
	type PortalSnapshot,
	type PublicPortalSnapshot,
	withReportedProgress,
} from "@renown/game-data";
import { useEffect, useRef, useState } from "react";

import { PORTAL_PATH, takeEarly } from "@/lib/early-session";
import { isMercMarked } from "@/lib/merc-mark";

import {
	flushPortalOnHide,
	forgetPlayer,
	loadLastPlayerPortal,
	loadSavedPortal,
	type SavedPlayer,
	type SavedPortal,
	savePortalLater,
} from "./offline";
import type { ActivityStatus } from "./playlist-data";
import { fetchLeaderboards } from "./portal/leaderboard-entries";
import {
	isWholePortal,
	useRecordRefresh,
	withBoardsAndProfile,
	withFreshRecord,
} from "./record-refresh";
import { isOwnRecord } from "./record-state";
import { useLoadAgain } from "./use-load-again";
import { useServerActivity } from "./use-server-activity";

interface PortalDataOptions {
	authPending: boolean;
	/** True while the browser says it has a network. */
	networkUp: boolean;
	refetchSession: () => unknown;
	/** The time the server drew the page at, for the first snapshot. */
	serverNow?: number;
	/** The signed-in account, or null for a guest. */
	user: SavedPlayer | null;
}

/** Asks the API for something that is this visitor's own. */
function askOwn(path: string, signal: AbortSignal): Promise<Response> {
	return fetch(new URL(path, env.NEXT_PUBLIC_SERVER_URL), {
		cache: "no-store",
		credentials: "include",
		signal,
	});
}

/** The merc's own profile; null when the API does not give it. */
async function askProfile(
	signal: AbortSignal
): Promise<PortalSnapshot["profile"] | null> {
	const response = await askOwn("/api/renown/profile", signal);
	return response.ok
		? ((await response.json()) as PortalSnapshot["profile"])
		: null;
}

/** The portal's data: what the page's head asked for, else a new answer. */
async function askPortal(signal: AbortSignal): Promise<Response> {
	const address = new URL(PORTAL_PATH, env.NEXT_PUBLIC_SERVER_URL).href;
	const early = await takeEarly(address)?.catch(() => undefined);
	return early?.ok ? early : askOwn(PORTAL_PATH, signal);
}

export function usePortalData({
	authPending,
	networkUp,
	refetchSession,
	serverNow,
	user,
}: PortalDataOptions) {
	// The browser can say it is online while nothing gets through (a dead
	// Wi-Fi, a captive portal). A request that fails at the network level
	// counts as offline too, until one gets through again.
	const [apiDown, setApiDown] = useState(false);
	const online = networkUp && !apiDown;
	// The data last saved on this device, shown at once and whenever there is
	// no network. Without a network the session cannot be checked, so the
	// player who was signed in last keeps their record on screen.
	const [saved, setSaved] = useState<SavedPortal | null>(null);
	/** True once this visit got data from the network: only that is saved. */
	const fresh = useRef(false);
	/** When the data on screen came from the API. */
	const [dataAt, setDataAt] = useState<number | null>(null);
	/**
	 * Whose record the snapshot holds: the account the API answered for, or
	 * the player saved on this device (null for a visitor). Undefined while
	 * it holds no answer at all, only the built-in defaults.
	 */
	const [recordFor, setRecordFor] = useState<string | null | undefined>(
		undefined
	);
	/** The last load brought no record. Another one starts with `retry`. */
	const [failed, setFailed] = useState(false);
	const [tries, setTries] = useState(0);
	const [snapshot, setSnapshot] = useState<PortalSnapshot>(() =>
		getPortalSnapshot(new Date(serverNow ?? Date.now()))
	);
	const [activityStatus, setActivityStatus] =
		useState<ActivityStatus>("loading");
	const [ownedSpellItems, setOwnedSpellItems] = useState<Set<string>>(
		() => new Set(snapshot.profile.ownedSpellItems)
	);
	// A merc who was signed in here last: their data waits for the session
	// check. Asked for before it, the answer was thrown away and asked again.
	const waits =
		authPending && typeof document !== "undefined" && isMercMarked();
	const sessionUserId = user?.id ?? null;
	const sessionName = user?.name ?? "";
	const sessionImage = user?.image ?? null;

	// Shows the saved data before the network answers, and instead of it when
	// there is none. The live server list is not restored: it would offer
	// servers that may be gone.
	useEffect(() => {
		if (authPending) {
			return;
		}
		let found: SavedPortal | null;
		if (sessionUserId) {
			found = loadSavedPortal(sessionUserId);
		} else if (online) {
			found = loadSavedPortal(null);
		} else {
			found = loadLastPlayerPortal() ?? loadSavedPortal(null);
		}
		setSaved(found);
		if (found && !fresh.current) {
			setSnapshot({ ...found.snapshot, activity: [] });

			setOwnedSpellItems(new Set(found.snapshot.profile.ownedSpellItems));
			setDataAt(found.savedAt);
			setRecordFor(found.player?.id ?? null);
		}
	}, [authPending, sessionUserId, online]);

	// Keeps what the API sent for the next visit, per player. After a change of
	// session the last answer stays on screen for a moment: it is not theirs.
	const own = isOwnRecord({ authPending, recordFor, userId: sessionUserId });
	useEffect(() => {
		if (fresh.current && own && online) {
			savePortalLater(
				sessionUserId
					? { id: sessionUserId, image: sessionImage, name: sessionName }
					: null,
				snapshot
			);
		}
	}, [snapshot, own, online, sessionUserId, sessionName, sessionImage]);

	// That save waits for an idle moment, but not past the end of the page.
	useEffect(() => flushPortalOnHide(), []);

	// Back online: check the session again, so a signed-in player is not
	// shown as signed out for the rest of the visit.
	const wasOnline = useRef(online);
	useEffect(() => {
		if (online && !wasOnline.current) {
			void refetchSession();
		}
		wasOnline.current = online;
	}, [online, refetchSession]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: tries only starts a new load
	useEffect(() => {
		if (!networkUp) {
			setActivityStatus("offline");
			return;
		}
		// The server list keeps asking while the API is unreachable. When it
		// gets through, this runs again.
		if (apiDown || waits) {
			return;
		}
		setFailed(false);
		const controller = new AbortController();
		async function load() {
			try {
				// Side by side, but put on screen after the portal's answer, which
				// would wipe them. One that fails is heard where it is awaited.
				const boards = fetchLeaderboards(controller.signal);
				boards.catch(() => undefined);
				const ownProfile = sessionUserId
					? askProfile(controller.signal)
					: Promise.resolve(null);
				ownProfile.catch(() => undefined);
				const response = await askPortal(controller.signal);
				if (!response.ok) {
					setFailed(true);
					setActivityStatus((status) =>
						status === "ready" ? status : "error"
					);
					return;
				}
				const answer = (await response.json()) as PublicPortalSnapshot;
				// The head's request does not end with this load.
				if (controller.signal.aborted) {
					return;
				}
				if (isWholePortal(answer)) {
					// A visitor's answer has no progress on its contracts and a
					// signed-in one the merc's own: nothing here adds a count.
					const next = withReportedProgress(answer);
					fresh.current = true;
					setDataAt(Date.now());
					setRecordFor(sessionUserId);
					// This answer carries no servers of its own, so it must not wipe
					// the list the activity request has already brought.
					setSnapshot((current) =>
						current.activity.length > 0 && !next.activity?.length
							? { ...next, activity: current.activity }
							: next
					);

					if (Array.isArray(next.activity)) {
						setActivityStatus("ready");
					}
				} else {
					setFailed(true);
				}
				// In one change, so the screen is drawn and the copy saved once. One
				// that fails does not take the other with it.
				const [boardsDone, profileDone] = await Promise.allSettled([
					boards,
					ownProfile,
				]);
				if (controller.signal.aborted) {
					return;
				}
				const rows = boardsDone.status === "fulfilled" ? boardsDone.value : [];
				const profile =
					profileDone.status === "fulfilled" ? profileDone.value : null;
				if (rows.length > 0 || profile) {
					setSnapshot((current) =>
						withBoardsAndProfile(current, rows, profile)
					);
				}
				if (profile) {
					setOwnedSpellItems(new Set(profile.ownedSpellItems));
				}
				for (const done of [boardsDone, profileDone]) {
					if (done.status === "rejected") {
						throw done.reason;
					}
				}
			} catch (error) {
				if (error instanceof Error && error.name === "AbortError") {
					return;
				}
				if (error instanceof TypeError) {
					setApiDown(true);
					setActivityStatus("offline");
					return;
				}
				setFailed(true);
				setActivityStatus((status) => (status === "ready" ? status : "error"));
			}
		}
		void load();
		return () => controller.abort();
	}, [sessionUserId, networkUp, apiDown, tries, waits]);

	useServerActivity({ networkUp, setActivityStatus, setApiDown, setSnapshot });
	useRecordRefresh({
		enabled: online && !authPending && recordFor === sessionUserId,
		onFresh(record) {
			fresh.current = true;
			setFailed(false);
			setDataAt(Date.now());
			setSnapshot((current) => withFreshRecord(current, record));
			if (record.profile) {
				setOwnedSpellItems(new Set(record.profile.ownedSpellItems));
			}
		},
		season: snapshot.season,
		signedIn: sessionUserId !== null,
	});

	/** Asks for the record again after a load that brought none. */
	function retry() {
		setApiDown(false);
		setTries((count) => count + 1);
	}
	useLoadAgain(retry);

	/** Drops this player's saved record from the device. */
	function forgetOnDevice(playerId: string | null) {
		fresh.current = false;
		if (playerId) {
			forgetPlayer(playerId);
		}
		setSaved(null);
		setSnapshot(getPortalSnapshot(new Date(serverNow ?? Date.now())));
		setDataAt(null);
		setRecordFor(undefined);
	}

	return {
		activityStatus,
		dataAt,
		failed,
		forgetOnDevice,
		online,
		ownedSpellItems,
		recordFor,
		retry,
		saved,
		setOwnedSpellItems,
		setSnapshot,
		snapshot,
	};
}
