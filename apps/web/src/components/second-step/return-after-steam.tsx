"use client";

// Steam sends everyone who signs in to Play. Someone who had to sign in again
// in the middle of something goes on to the page they were on instead
// (lib/return-path.ts).

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { takeReturnPath } from "@/lib/return-path";

export function ReturnAfterSteam() {
	const router = useRouter();
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const path = params.get("steam") === "connected" ? takeReturnPath() : null;
		if (path) {
			router.replace(path);
		}
	}, [router]);
	return null;
}
