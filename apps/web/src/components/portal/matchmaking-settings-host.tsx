"use client";

// Loads a player's matchmaking settings and opens their dialog. The dialog
// (matchmaking-settings.tsx) is its own chunk, fetched after the page
// (warm-later.ts), so the first view does not wait for it.

import dynamic from "next/dynamic";

import { warmLater } from "../shell/warm-later";
import { useMatchmakingSettings } from "../use-matchmaking-settings";

const loadDialog = () =>
	import("./matchmaking-settings").then(
		(module) => module.MatchmakingSettingsDialog
	);
const MatchmakingSettingsDialog = dynamic(loadDialog, { ssr: false });

warmLater(loadDialog);

/**
 * The dialog while it is open, for a player signed in with Steam. Mounted
 * once for the whole page.
 */
export function MatchmakingSettingsHost({ enabled }: { enabled: boolean }) {
	const { load, open, settings } = useMatchmakingSettings(enabled);
	return enabled && open ? (
		<MatchmakingSettingsDialog load={load} settings={settings} />
	) : null;
}
