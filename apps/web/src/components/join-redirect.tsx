"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { keepCallUp } from "./enlistment";

/** Sends a visitor from a call-up link (/join/NAME) on to the recruiting
 *  office. The friend's name is kept for the enlistment, so the address the
 *  visitor lands on is a clean /enlist. */
export function JoinRedirect({ code }: { code: string }) {
	const router = useRouter();
	useEffect(() => {
		// Without storage the name rides along in the address instead.
		const target = keepCallUp(code)
			? "/enlist"
			: `/enlist?by=${encodeURIComponent(code)}`;
		router.replace(target as Route);
	}, [router, code]);
	return null;
}
