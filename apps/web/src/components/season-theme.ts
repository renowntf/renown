"use client";

// The season's holiday dress on this device: which theme the site wears
// (winter, halloween...) and whether the snow is on.
//
// The theme is data, not a date check: the API sends it in the portal
// snapshot (`seasonalTheme`, from the season's `theme` field in game-data,
// which Admin sets). The portal publishes it here; pages that never load the
// snapshot, such as the Season 0 page, read the last one seen on this device,
// for as long as the calendar stays on the theme it had that day, or the
// default season's when there is none (the default is "auto": winter
// from 1 December to 7 January, whatever the season's name). `SeasonalEffects` puts it on
// <html data-season="...">, which every festive rule in smissmas.css keys on.

import { type SeasonalThemeId, seasonalThemeById } from "@renown/game-data";
import { useSyncExternalStore } from "react";

import {
	calendarTheme,
	keptTheme,
	SEASON_THEME_KEY as THEME_KEY,
	themeToKeep,
} from "@/lib/season-boot-script";

const SNOW_KEY = "renown.snow";

export interface SeasonThemeState {
	/** The visitor turned the snow off. */
	snowOff: boolean;
	theme: SeasonalThemeId;
}

const SERVER_STATE: SeasonThemeState = {
	snowOff: false,
	theme: calendarTheme(new Date()),
};

function read(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string) {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		// Private mode: it holds until the page is closed.
	}
}

/**
 * `?season-theme=winter` dresses this page in a theme without saving it, to
 * check a theme before its season starts. It changes only how the page looks:
 * the contracts still come from the API.
 */
function previewTheme(): SeasonalThemeId | null {
	try {
		return (
			seasonalThemeById(
				new URLSearchParams(window.location.search).get("season-theme")
			)?.id ?? null
		);
	} catch {
		return null;
	}
}

const preview = typeof window === "undefined" ? null : previewTheme();

function readState(): SeasonThemeState {
	if (typeof window === "undefined") {
		return SERVER_STATE;
	}
	const now = new Date();
	return {
		snowOff: read(SNOW_KEY) === "off",
		theme: preview ?? keptTheme(read(THEME_KEY), now) ?? calendarTheme(now),
	};
}

let state: SeasonThemeState | null = null;
const listeners = new Set<() => void>();

function current(): SeasonThemeState {
	state ??= readState();
	return state;
}

function change(next: SeasonThemeState) {
	const before = current();
	if (before.snowOff === next.snowOff && before.theme === next.theme) {
		return;
	}
	state = next;
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** The theme the API says the season wears. Unknown ids are ignored. */
export function publishSeasonTheme(id: unknown) {
	const theme = seasonalThemeById(id)?.id;
	if (!theme) {
		return;
	}
	write(THEME_KEY, themeToKeep(theme, new Date()));
	change({ ...current(), theme: preview ?? theme });
}

export function setSnowOff(snowOff: boolean) {
	write(SNOW_KEY, snowOff ? "off" : "on");
	change({ ...current(), snowOff });
}

/** The season's theme and the snow setting. The server renders the default. */
export function useSeasonTheme(): SeasonThemeState {
	return useSyncExternalStore(subscribe, current, () => SERVER_STATE);
}
