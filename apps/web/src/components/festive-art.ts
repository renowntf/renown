"use client";

// TF2's own Smissmas art for the robots: the B.M.O.C. icon and the Festive
// weapon icons, extracted to /assets/renown/cosmetics/festive/ and listed in
// the cosmetics manifest with each weapon's TF2 model. The site asks the
// manifest what is there and draws only that, so a picture that has not been
// extracted yet is never a broken image: the hat falls back to the drawn one
// in smissmas.css, and a missing Festive weapon is simply not shown.
//
// A robot's Festive weapon is the Festive version of the weapon its popfile
// puts in its hands (robotFestiveWeapon), matched by model, so a Demoknight
// never carries a grenade launcher and a Heavyweight Champ never a minigun.

import {
	type MvmRobotLoadout,
	robotFestiveWeapon,
	SMISSMAS_ROBOT_HAT,
} from "@renown/game-data";
import { useEffect, useState } from "react";

const COSMETICS = "/assets/renown/cosmetics";
const FESTIVE_DIR = "festive/";

interface ManifestEntry {
	file?: unknown;
	model?: unknown;
	name?: unknown;
}

/** One Festive weapon's icon, by its TF2 name and model. */
export interface FestiveWeaponArt {
	/** TF2's model path, such as
	 * "models/weapons/c_models/c_minigun/c_minigun.mdl". */
	model: string;
	/** Such as "Festive Minigun". */
	name: string;
	src: string;
}

export interface FestiveArt {
	/** The B.M.O.C. icon, when it has been extracted. */
	hat: string | null;
	/** The Festive weapon icons there are. */
	weapons: readonly FestiveWeaponArt[];
}

const NONE: FestiveArt = { hat: null, weapons: [] };

function slug(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

/** The festive art a cosmetics manifest lists: the hat by its name or file,
 * and every Festive weapon that names its model. */
export function festiveArtOf(entries: unknown): FestiveArt {
	if (!Array.isArray(entries)) {
		return NONE;
	}
	const hatSlug = slug(SMISSMAS_ROBOT_HAT);
	let hat: string | null = null;
	const weapons: FestiveWeaponArt[] = [];
	for (const entry of entries as ManifestEntry[]) {
		if (
			typeof entry?.file !== "string" ||
			!entry.file.startsWith(FESTIVE_DIR)
		) {
			continue;
		}
		const src = `${COSMETICS}/${entry.file}`;
		const name = typeof entry.name === "string" ? entry.name : "";
		const fileSlug = entry.file
			.slice(FESTIVE_DIR.length)
			.replace(/\.\w+$/, "");
		if (slug(name) === hatSlug || fileSlug === hatSlug) {
			hat = src;
		} else if (name && typeof entry.model === "string") {
			weapons.push({ model: entry.model, name, src });
		}
	}
	return { hat, weapons };
}

let request: Promise<FestiveArt> | null = null;

/** Reads the manifest once per page. Any failure means no festive art. */
export function loadFestiveArt(): Promise<FestiveArt> {
	request ??= fetch(`${COSMETICS}/manifest.json`)
		.then((response) => (response.ok ? response.json() : []))
		.then(festiveArtOf)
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

/** The icon of the Festive weapon a robot with this loadout carries, or
 * null: none for a weapon TF2 has no Festive version of, nor before its
 * icon has been extracted. */
export function festiveWeaponIcon(
	art: FestiveArt,
	loadout: MvmRobotLoadout | null
): FestiveWeaponArt | null {
	return robotFestiveWeapon(loadout, art.weapons);
}
