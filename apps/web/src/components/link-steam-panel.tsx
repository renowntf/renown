"use client";

// The one panel a screen shows when the API says its feature needs Steam
// (lib/steam-required.ts): "Link your Steam account to use <feature>" and
// the Steam button. Only a signed-in account without Steam gets that answer,
// so the button connects Steam to that account: the records stay with one
// account, which then signs in with Steam or with its email.
//
// One rule for every screen (SteamGate): where the panel shows, it stands in
// place of everything on that screen that needs Steam, so nothing else asks
// for Steam or shows empty or zero data the site could not read.

import { steamRequiredLine } from "@renown/game-data";
import type { ReactNode } from "react";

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
			<p className="rn-link-steam__line">{steamRequiredLine(feature)}</p>
			<SteamSignInButton label="Connect Steam" link />
		</div>
	);
}

/**
 * The link-Steam panel in place of `children` while `feature` is set (the API
 * said the account needs Steam for it), else `children` as they are.
 */
export function SteamGate({
	children,
	className,
	feature,
}: {
	children: ReactNode;
	className?: string;
	feature: SteamFeature | null | undefined;
}) {
	if (feature) {
		return <LinkSteamPanel className={className} feature={feature} />;
	}
	return children;
}
