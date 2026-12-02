"use client";

// The recruitment drive of an enlisted merc: `GET /api/renown/enlistment/drive`
// reads it, `POST` with `{ action }` reports for duty or marks an order done
// ("check-in", "call-up", "season-update"). The API checks every claim it
// can (enlisting, Steam, region, notice, friends) on its own; the site only
// asks. A malformed answer never reaches the screen.

import { env } from "@renown/env/web";
import type { RecruitDrive, RecruitOrderId } from "@renown/game-data";
import { RECRUIT_ORDERS } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

export type DriveAction = "check-in" | "call-up" | "season-update";

const ORDER_IDS = new Set<string>(RECRUIT_ORDERS.map((order) => order.id));

function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.floor(value)
		: 0;
}

export function parseDrive(value: unknown): RecruitDrive | null {
	if (!(value && typeof value === "object")) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	const checkIns = answer.checkIns as Record<string, unknown> | undefined;
	const referrals = answer.referrals as Record<string, unknown> | undefined;
	if (!(checkIns && referrals && Array.isArray(answer.done))) {
		return null;
	}
	if (typeof referrals.code !== "string" || referrals.code === "") {
		return null;
	}
	return {
		checkIns: {
			best: whole(checkIns.best),
			streak: whole(checkIns.streak),
			today: checkIns.today === true,
			total: whole(checkIns.total),
		},
		done: answer.done.filter(
			(id): id is RecruitOrderId => typeof id === "string" && ORDER_IDS.has(id)
		),
		referrals: {
			code: referrals.code,
			enlisted: whole(referrals.enlisted),
			steam: whole(referrals.steam),
		},
	};
}

const URL_PATH = "/api/renown/enlistment/drive";

/** The drive, and a way to report to it. Null drive: not enlisted, or no
 * drive on this API yet. */
export function useRecruitDrive(enlisted: boolean): {
	act: (action: DriveAction) => Promise<boolean>;
	busy: boolean;
	drive: RecruitDrive | null;
} {
	const [drive, setDrive] = useState<RecruitDrive | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (!enlisted) {
			setDrive(null);
			return;
		}
		const controller = new AbortController();
		fetch(new URL(URL_PATH, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((answer: unknown) => setDrive(parseDrive(answer)))
			.catch(() => {
				// No drive: the board stays hidden.
			});
		return () => controller.abort();
	}, [enlisted]);

	const act = useCallback(async (action: DriveAction) => {
		setBusy(true);
		try {
			const response = await fetch(
				new URL(URL_PATH, env.NEXT_PUBLIC_SERVER_URL),
				{
					body: JSON.stringify({ action }),
					credentials: "include",
					headers: { "content-type": "application/json" },
					method: "POST",
				}
			);
			const next = response.ok ? parseDrive(await response.json()) : null;
			if (next) {
				setDrive(next);
			}
			return next !== null;
		} catch {
			return false;
		} finally {
			setBusy(false);
		}
	}, []);

	return { act, busy, drive };
}
