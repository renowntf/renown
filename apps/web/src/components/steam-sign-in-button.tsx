"use client";

import { env } from "@renown/env/web";
import { Button } from "@renown/ui/components/button";
import { Gamepad2 } from "lucide-react";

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
				window.location.assign(link ? steamLinkUrl() : steamSignInUrl())
			}
			type="button"
		>
			<Gamepad2 aria-hidden="true" />
			{label}
		</Button>
	);
}
