"use client";

import { env } from "@renown/env/web";
import { Button } from "@renown/ui/components/button";
import { Gamepad2 } from "lucide-react";

export function steamSignInUrl(): string {
	return new URL("/api/auth/steam", env.NEXT_PUBLIC_SERVER_URL).toString();
}

export default function SteamSignInButton({
	className,
	label = "SIGN IN WITH STEAM",
}: {
	className?: string;
	label?: string;
}) {
	return (
		<Button
			aria-label={label}
			className={`steam-auth-button ${className ?? ""}`}
			data-testid="steam-sign-in"
			onClick={() => window.location.assign(steamSignInUrl())}
			type="button"
		>
			<Gamepad2 aria-hidden="true" />
			{label}
		</Button>
	);
}
