"use client";

// Your merc in the lineup looks where your pointer is, and the party sees it:
// each member's site tells the others where its merc looks (lineup-look.ts,
// POST /api/renown/party/look), and hears theirs on the party's topic of the
// event stream. Only while the mercs stand in 3D, on screen, in a tab that is
// open, and never with reduced motion.

import {
	type LookAim,
	PARTY_LOOK_EVENT,
	PARTY_LOOK_HEARD_MS,
	parsePartyLook,
} from "@renown/game-data";
import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";
import { ask } from "../chat/chat-api";
import { followStream } from "../chat/event-stream";
import type { Column } from "./lineup-columns";
import {
	createLookSender,
	type LookSender,
	someoneElseIn,
} from "./lineup-look";
import type { LineupStage } from "./lineup-stage-sizes";
import { useLineupParty } from "./use-lineup-party";

/** A still pointer holds your merc's eyes this long; a finger lets go
 * sooner, as it only taps. */
const HOLD_MS = 6000;
const TOUCH_HOLD_MS = 2500;

async function postLook(look: LookAim | null): Promise<boolean> {
	const answer = await ask(
		"/api/renown/party/look",
		{ body: { look }, method: "POST" },
		() => true,
		"The party did not see where your merc looks"
	);
	return answer.ok;
}

/** Whether the lineup can be seen: on screen, in the tab that is open. */
function useSeen(ref: RefObject<HTMLElement | null>, wanted: boolean): boolean {
	const [seen, setSeen] = useState(false);
	useEffect(() => {
		const element = ref.current;
		if (!(wanted && element)) {
			return;
		}
		let near = false;
		const tell = () => setSeen(near && document.visibilityState === "visible");
		const watch = new IntersectionObserver((entries) => {
			near = Boolean(entries.at(-1)?.isIntersecting);
			tell();
		});
		watch.observe(element);
		document.addEventListener("visibilitychange", tell);
		return () => {
			watch.disconnect();
			document.removeEventListener("visibilitychange", tell);
			setSeen(false);
		};
	}, [ref, wanted]);
	return seen;
}

export function useLineupLooks({
	columns,
	docked,
	drawn,
	mode,
	setRef,
	stageRef,
	stageVersion,
}: {
	columns: readonly Column[];
	/** The page has the chat dock, which knows the party: every one but the
	 * end screen. */
	docked: boolean;
	/** The places whose model stands. */
	drawn: ReadonlySet<number>;
	mode: "wait" | "3d" | "flat";
	setRef: RefObject<HTMLElement | null>;
	stageRef: RefObject<LineupStage | null>;
	stageVersion: number;
}): void {
	const standing = mode === "3d" && stageVersion > 0 && drawn.size > 0;
	const seen = useSeen(setRef, standing);
	const mine = columns.findIndex(
		(column) => column.kind === "merc" && column.merc.you
	);
	const you = columns[mine];
	const mySteamId = you?.kind === "merc" ? (you.merc.steamId ?? null) : null;
	const partyId = useLineupParty({
		asks: seen && someoneElseIn(columns) && !prefersReducedMotion(),
		docked,
		steamId: mySteamId,
	});

	const ownRef = useRef<LookAim | null>(null);
	const othersRef = useRef(new Map<string, LookAim>());
	const senderRef = useRef<LookSender | null>(null);
	const columnsRef = useRef(columns);

	const show = useCallback(() => {
		const aims = new Map<number, LookAim>();
		columnsRef.current.forEach((column, index) => {
			if (column.kind !== "merc") {
				return;
			}
			const aim = column.merc.you
				? ownRef.current
				: othersRef.current.get(column.merc.steamId ?? "");
			if (aim) {
				aims.set(index, aim);
			}
		});
		stageRef.current?.look(aims);
	}, [stageRef]);

	// Someone came, left or changed places: every look goes with its merc.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new stage or newly drawn mercs need their looks again
	useEffect(() => {
		columnsRef.current = columns;
		show();
	}, [columns, drawn, stageVersion, show]);

	// Your own merc follows the pointer.
	useEffect(() => {
		if (!seen || mine < 0 || prefersReducedMotion()) {
			return;
		}
		let rest: number | undefined;
		const set = (aim: LookAim | null) => {
			ownRef.current = aim;
			show();
			senderRef.current?.look(aim);
		};
		const letGo = () => {
			window.clearTimeout(rest);
			set(null);
		};
		const follow = (event: PointerEvent) => {
			const aim = stageRef.current?.aimTo(mine, event.clientX, event.clientY);
			if (!aim) {
				return;
			}
			window.clearTimeout(rest);
			rest = window.setTimeout(
				letGo,
				event.pointerType === "touch" ? TOUCH_HOLD_MS : HOLD_MS
			);
			set(aim);
		};
		const leave = (event: PointerEvent) => {
			// A finger always leaves when it lifts: its look holds a moment.
			if (event.pointerType !== "touch") {
				letGo();
			}
		};
		const page = document.documentElement;
		window.addEventListener("pointermove", follow, { passive: true });
		window.addEventListener("pointerdown", follow, { passive: true });
		page.addEventListener("pointerleave", leave);
		return () => {
			window.removeEventListener("pointermove", follow);
			window.removeEventListener("pointerdown", follow);
			page.removeEventListener("pointerleave", leave);
			letGo();
		};
	}, [seen, mine, show, stageRef]);

	// The party: yours to them, theirs to you.
	useEffect(() => {
		if (!(seen && partyId && mySteamId) || prefersReducedMotion()) {
			return;
		}
		const others = othersRef.current;
		const quiet = new Map<string, number>();
		const forget = (steamId: string) => {
			window.clearTimeout(quiet.get(steamId));
			quiet.delete(steamId);
			others.delete(steamId);
		};
		const sender = createLookSender(postLook);
		sender.look(ownRef.current);
		senderRef.current = sender;
		const unfollow = followStream({
			onEvent(event) {
				const heard =
					event.type === PARTY_LOOK_EVENT ? parsePartyLook(event.data) : null;
				if (!heard || heard.steamId === mySteamId) {
					return;
				}
				const { look, steamId } = heard;
				forget(steamId);
				if (look) {
					others.set(steamId, look);
					quiet.set(
						steamId,
						window.setTimeout(() => {
							forget(steamId);
							show();
						}, PARTY_LOOK_HEARD_MS)
					);
				}
				show();
				sender.heard();
			},
			topics: [`party:${partyId}`],
		});
		return () => {
			unfollow();
			sender.stop();
			senderRef.current = null;
			for (const steamId of [...quiet.keys()]) {
				forget(steamId);
			}
			show();
		};
	}, [seen, partyId, mySteamId, show]);
}
