"use client";

import { env } from "@renown/env/web";
import { Button } from "@renown/ui/components/button";
import { leavingPage } from "@renown/ui/lib/drawer-stack";
import { Gamepad2 } from "lucide-react";

import { confirmConnectSteam } from "@/lib/connect-steam";

export function steamSignInUrl(): string {
	return new URL("/api/auth/steam", env.NEXT_PUBLIC_SERVER_URL).toString();
}

/**
 * Connects Steam to the account that is signed in, instead of signing in to
 * the Steam account's own. The API sends the visitor back to /account with
 * how it went; a guest lands on the sign-in page.
 */
export function steamLinkUrl(): string {
	const url = new URL("/api/auth/steam", env.NEXT_PUBLIC_SERVER_URL);
	url.searchParams.set("link", "1");
	return url.toString();
}

/** Goes to Steam to connect it, once an account with two-step sign-in has
 *  confirmed. Closing the confirm sheet stays on the page. */
export async function goConnectSteam({
	confirm = confirmConnectSteam,
	go = (url: string) => window.location.assign(url),
	leave = leavingPage,
}: {
	confirm?: () => Promise<boolean>;
	go?: (url: string) => void;
	leave?: () => void;
} = {}): Promise<void> {
	if (await confirm()) {
		// On a phone the confirm drawer is closing: its step back in the
		// history would stop the browser on its way to Steam.
		leave();
		go(steamLinkUrl());
	}
}

export default function SteamSignInButton({
	className,
	label = "SIGN IN WITH STEAM",
	link = false,
}: {
	className?: string;
	label?: string;
	/** Connect Steam to the signed-in account rather than sign in with it. */
	link?: boolean;
}) {
	return (
		<Button
			aria-label={label}
			className={`steam-auth-button ${className ?? ""}`}
			data-testid={link ? "steam-connect" : "steam-sign-in"}
			onClick={() =>
				link ? goConnectSteam() : window.location.assign(steamSignInUrl())
			}
			type="button"
		>
			<Gamepad2 aria-hidden="true" />
			{label}
		</Button>
	);
}
