"use client";

// The one panel a screen shows when the API says its feature needs Steam
// (lib/steam-required.ts): "Link your Steam account to use <feature>" and
// the Steam button. Steam sign-in does not link to an email account yet, so
// the button is the Steam sign-in itself.

import { steamRequiredLine } from "@renown/game-data";

import type { SteamFeature } from "@/lib/steam-required";

import SteamSignInButton from "./steam-sign-in-button";

export function LinkSteamPanel({
	className,
	feature,
}: {
	className?: string;
	feature: SteamFeature;
}) {
	return (
		<div
			className={`rn-link-steam ${className ?? ""}`}
			data-feature={feature}
			data-testid="link-steam"
		>
			<p>{steamRequiredLine(feature)}</p>
			<SteamSignInButton label="Sign in with Steam" />
		</div>
	);
}
