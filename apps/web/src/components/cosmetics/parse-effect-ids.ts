// Cosmetic kinds and looks from the API: the kind of an item under the names
// Engineering may use, and the effect id of an unusual, profile effect,
// frame, backdrop or nameplate from an id, a TF2 particle name or a label.

import { slug, text } from "./parse-loose";
import {
	BACKDROP_IDS,
	type BackdropId,
	COSMETIC_KINDS,
	type CosmeticItem,
	type CosmeticKind,
	type CosmeticSlot,
	FRAME_IDS,
	isCosmeticSlot,
	type FrameId,
	NAMEPLATE_IDS,
	type NameplateId,
	PROFILE_EFFECT_IDS,
	type ProfileEffectId,
	UNUSUAL_EFFECT_IDS,
	type UnusualEffectId,
} from "./types";

const KIND_ALIASES: Readonly<Record<string, CosmeticKind>> = {
	australium: "australium",
	australiumweapon: "australium",
	avatarbackground: "backdrop",
	avatarbg: "backdrop",
	avatarframe: "frame",
	backdrop: "backdrop",
	background: "backdrop",
	banner: "banner",
	decoration: "hat",
	effect: "unusual",
	frame: "frame",
	hat: "hat",
	header: "banner",
	namecolor: "paint",
	namecolour: "paint",
	nameplate: "nameplate",
	noisemaker: "noisemaker",
	paint: "paint",
	paintcan: "paint",
	plate: "nameplate",
	pose: "pose",
	profileeffect: "profileEffect",
	sheen: "sheen",
	killstreak: "sheen",
	killstreaksheen: "sheen",
	sound: "noisemaker",
	title: "title",
	unusual: "unusual",
	unusualeffect: "unusual",
};

export function parseKind(value: unknown): CosmeticKind | null {
	const raw = text(value);
	if (!raw) {
		return null;
	}
	if ((COSMETIC_KINDS as readonly string[]).includes(raw)) {
		return raw as CosmeticKind;
	}
	return KIND_ALIASES[raw.toLowerCase().replace(/[^a-z]/g, "")] ?? null;
}

/** An equip slot under any name parseKind reads; a kind with no slot is null. */
export function parseSlot(value: unknown): CosmeticSlot | null {
	const kind = parseKind(value);
	return isCosmeticSlot(kind) ? kind : null;
}

// Looks (effect ids) -------------------------------------------------------

function pick<T extends string>(
	list: readonly T[],
	value: unknown
): T | undefined {
	const raw = text(value);
	if (!raw) {
		return;
	}
	const clean = slug(raw);
	return (
		list.find((id) => id === clean) ??
		// "frame-hazard", "unusual_burning_flames", "profile-effect:money-rain"
		list.find((id) => clean.endsWith(`-${id}`) || clean.startsWith(`${id}-`))
	);
}

/** TF2 particle names and spellings Engineering may send for an unusual. */
const UNUSUAL_ALIASES: Readonly<Record<string, UnusualEffectId>> = {
	"circling-tf": "circling-tf-logo",
	"haunted-ghosts": "green-energy",
	"massed-flies": "circling-tf-logo",
	"nuts-n-bolts": "circling-tf-logo",
	"orbiting-fire": "scorching-flames",
	"orbiting-planets": "circling-tf-logo",
	smoking: "burning-flames",
	"stormy-storm": "purple-energy",
	"tf-logo": "circling-tf-logo",
	"unusual-robot-holo-glow-green": "green-energy",
	"unusual-robot-orbit-binary": "circling-tf-logo",
	"unusual-robot-radioactive": "green-energy",
	"unusual-robot-time-warp": "purple-energy",
};

export function parseUnusualId(value: unknown): UnusualEffectId | undefined {
	const raw = text(value);
	if (!raw) {
		return;
	}
	const direct = pick(UNUSUAL_EFFECT_IDS, raw);
	if (direct) {
		return direct;
	}
	const clean = slug(raw);
	for (const [alias, id] of Object.entries(UNUSUAL_ALIASES)) {
		if (clean === alias || clean.endsWith(`-${alias}`)) {
			return id;
		}
	}
}

export function parseProfileEffectId(
	value: unknown
): ProfileEffectId | undefined {
	return pick(PROFILE_EFFECT_IDS, value);
}

export function parseFrameId(value: unknown): FrameId | undefined {
	const raw = text(value);
	if (!raw) {
		return;
	}
	const clean = slug(raw);
	if (clean === "mann-co-stamp" || clean.endsWith("-stamp")) {
		return "stamp";
	}
	if (clean.includes("casual")) {
		return "casual-shell";
	}
	return pick(FRAME_IDS, raw);
}

export function parseBackdropId(value: unknown): BackdropId | undefined {
	const raw = text(value);
	if (!raw) {
		return;
	}
	const clean = slug(raw);
	if (clean.includes("wrapping") || clean.includes("smissmas")) {
		return "wrapping-paper";
	}
	if (clean.includes("ecto") || clean.includes("haunted")) {
		return "ectoplasm";
	}
	if (clean.includes("red")) {
		return "red-rays";
	}
	if (clean.includes("blu") && !clean.includes("blueprint")) {
		return "blu-rays";
	}
	return pick(BACKDROP_IDS, raw);
}

export function parseNameplateId(value: unknown): NameplateId | undefined {
	const raw = text(value);
	if (!raw) {
		return;
	}
	const clean = slug(raw);
	if (clean.includes("wrapping")) {
		return "wrapping-paper";
	}
	if (clean.includes("paper")) {
		return "mann-paper";
	}
	if (clean.includes("gravel")) {
		return "gravel";
	}
	if (clean.includes("saxxy")) {
		return "saxxy";
	}
	return pick(NAMEPLATE_IDS, raw);
}

/** The look of an item of `kind`, from whatever field names it. */
export function effectOf(
	kind: CosmeticKind,
	value: unknown
): CosmeticItem["effect"] | undefined {
	switch (kind) {
		case "unusual":
			return parseUnusualId(value);
		case "profileEffect":
			return parseProfileEffectId(value);
		case "frame":
			return parseFrameId(value);
		case "nameplate":
			return parseNameplateId(value);
		case "backdrop":
			return parseBackdropId(value);
		default:
			return;
	}
}
