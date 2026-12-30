"use client";

import { PLAY_PATH } from "@renown/game-data";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { keepCallUp } from "./enlistment";

/** Sends a visitor from a call-up link (/join/NAME) on to the recruiting
 *  office. The friend's name is kept for the enlistment, so the address the
 *  visitor lands on is a clean /enlist. Once play is open it sends them to
 *  Play: there is nothing to enlist for. */
export function JoinRedirect({ code, open }: { code: string; open: boolean }) {
	const router = useRouter();
	useEffect(() => {
		if (open) {
			router.replace(PLAY_PATH);
			return;
		}
		// Without storage the name rides along in the address instead.
		const target = keepCallUp(code)
			? "/enlist"
			: `/enlist?by=${encodeURIComponent(code)}`;
		router.replace(target as Route);
	}, [router, code, open]);
	return null;
}
