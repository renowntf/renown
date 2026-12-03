"use client";

// TF2's own Smissmas art for the robots: the B.M.O.C. icon and the Festive
// weapon icons, extracted to /assets/renown/cosmetics/festive/ and listed in
// the cosmetics manifest. The site asks the manifest what is there and draws
// only that, so a picture that has not been extracted yet is never a broken
// image: the hat falls back to the drawn one in smissmas.css, and a missing
// Festive weapon is simply not shown.

import { festiveWeaponOf, SMISSMAS_ROBOT_HAT } from "@renown/game-data";
import { useEffect, useState } from "react";

const COSMETICS = "/assets/renown/cosmetics";
const FESTIVE_DIR = "festive/";

interface ManifestEntry {
	file?: unknown;
	name?: unknown;
}

export interface FestiveArt {
	/** The B.M.O.C. icon, when it has been extracted. */
	hat: string | null;
	/** Festive weapon icons by TF2 name, such as "Festive Minigun". */
	weapons: Readonly<Record<string, string>>;
}

const NONE: FestiveArt = { hat: null, weapons: {} };

function slug(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

let request: Promise<FestiveArt> | null = null;

/** Reads the manifest once per page. Any failure means no festive art. */
export function loadFestiveArt(): Promise<FestiveArt> {
	request ??= fetch(`${COSMETICS}/manifest.json`)
		.then((response) => (response.ok ? response.json() : []))
		.then((entries: unknown) => {
			const art: { hat: string | null; weapons: Record<string, string> } = {
				hat: null,
				weapons: {},
			};
			if (!Array.isArray(entries)) {
				return art;
			}
			const hatSlug = slug(SMISSMAS_ROBOT_HAT);
			for (const entry of entries as ManifestEntry[]) {
				if (typeof entry?.file !== "string") {
					continue;
				}
				if (!entry.file.startsWith(FESTIVE_DIR)) {
					continue;
				}
				const url = `${COSMETICS}/${entry.file}`;
				const name = typeof entry.name === "string" ? entry.name : "";
				const fileSlug = entry.file
					.slice(FESTIVE_DIR.length)
					.replace(/\.\w+$/, "");
				if (slug(name) === hatSlug || fileSlug === hatSlug) {
					art.hat = url;
				} else if (name) {
					art.weapons[name] = url;
				}
				// Known by file name too, in case the manifest names it differently.
				if (fileSlug.startsWith("festive-")) {
					const title = fileSlug
						.split("-")
						.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
						.join(" ");
					art.weapons[title] ??= url;
				}
			}
			return art;
		})
		.catch(() => NONE);
	return request;
}

/** The festive art there is. Empty until the manifest has been read. */
export function useFestiveArt(enabled = true): FestiveArt {
	const [art, setArt] = useState<FestiveArt>(NONE);
	useEffect(() => {
		if (!enabled) {
			return;
		}
		let live = true;
		loadFestiveArt().then((found) => {
			if (live) {
				setArt(found);
			}
		});
		return () => {
			live = false;
		};
	}, [enabled]);
	return art;
}

/** The icon of a robot's Festive weapon, or null when there is none yet. */
export function festiveWeaponIcon(
	art: FestiveArt,
	className: string | null
): { name: string; src: string } | null {
	const name = festiveWeaponOf(className);
	if (!name) {
		return null;
	}
	const src =
		art.weapons[name] ??
		Object.entries(art.weapons).find(([key]) => slug(key) === slug(name))?.[1];
	return src ? { name, src } : null;
}
