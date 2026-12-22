"use client";

// The first paint takes the visitor for the merc of the last visit
// (lib/merc-mark.ts); the finished session check has the last word.

import { useEffect } from "react";

import { markMerc } from "@/lib/merc-mark";

export function useMercMark(signedIn: boolean, checking: boolean): void {
	useEffect(() => {
		if (!checking) {
			markMerc(signedIn);
		}
	}, [checking, signedIn]);
}
