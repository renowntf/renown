// The card look of a merc from their equipped loadout and the Catalog: name
// paint, title, hat, frame, backdrop, unusual, profile effect, nameplate,
// banner and the merc as their picture. Pure: no requests, no state.

import { avatarClassOf, CUSTOM_TITLE_ID } from "@renown/game-data";

import {
	parseBackdropId,
	parseFrameId,
	parseNameplateId,
	parseProfileEffectId,
	parseUnusualId,
} from "./parse-effect-ids";
import type {
	CardLook,
	CosmeticItem,
	CosmeticKind,
	CosmeticLoadout,
} from "./types";
import { wornId } from "./types";

function itemOf(
	equipped: CosmeticLoadout,
	kind: CosmeticKind,
	catalog: readonly CosmeticItem[]
): { id: string; item: CosmeticItem | undefined } | null {
	const id = wornId(equipped, kind);
	if (!id) {
		return null;
	}
	const item = catalog.find((entry) => entry.id === id);
	// An item from another slot is never drawn in this one.
	return { id, item: item && item.kind !== kind ? undefined : item };
}

/** The card look of an equipped loadout. */
export function lookOf(
	base: Pick<CardLook, "displayName" | "steamId" | "avatarUrl" | "team">,
	equipped: CosmeticLoadout | undefined,
	catalog: readonly CosmeticItem[]
): CardLook {
	const look: CardLook = { ...base };
	if (!equipped) {
		return look;
	}
	const paint = itemOf(equipped, "paint", catalog);
	if (paint?.item?.color) {
		look.nameColor = paint.item.color;
		if (paint.item.color2) {
			look.nameColor2 = paint.item.color2;
		}
		if (paint.item.shine) {
			look.nameShine = true;
		}
	}
	const title = itemOf(equipped, "title", catalog);
	if (title?.item) {
		look.title =
			title.id === CUSTOM_TITLE_ID ? equipped.titleText : title.item.name;
	}
	const hat = itemOf(equipped, "hat", catalog);
	if (hat?.item) {
		look.hatName = hat.item.name;
		look.hatQuality = hat.item.quality;
		if (hat.item.image) {
			look.hatImage = hat.item.image;
		}
	}
	// Effects: the catalog's `effect`, else read from the item id itself, so a
	// look still draws while the catalog is loading or misses an item.
	const frame = itemOf(equipped, "frame", catalog);
	if (frame) {
		look.frame = parseFrameId(frame.item?.effect ?? frame.id);
	}
	const backdrop = itemOf(equipped, "backdrop", catalog);
	if (backdrop) {
		look.backdrop = parseBackdropId(backdrop.item?.effect ?? backdrop.id);
	}
	const unusual = itemOf(equipped, "unusual", catalog);
	if (unusual) {
		look.unusual = parseUnusualId(unusual.item?.effect ?? unusual.id);
	}
	const profileEffect = itemOf(equipped, "profileEffect", catalog);
	if (profileEffect) {
		look.profileEffect = parseProfileEffectId(
			profileEffect.item?.effect ?? profileEffect.id
		);
	}
	const nameplate = itemOf(equipped, "nameplate", catalog);
	if (nameplate) {
		look.nameplate = parseNameplateId(nameplate.item?.effect ?? nameplate.id);
	}
	const banner = itemOf(equipped, "banner", catalog);
	if (banner?.item?.image) {
		look.banner = banner.item.image;
	}
	// The class is in the item's id, so he stands while the catalog loads.
	const classId = avatarClassOf(equipped.avatar);
	if (classId) {
		const { hat: hatId, paint: paintId, pose } = equipped;
		look.merc = {
			classId,
			...(hatId ? { hat: hatId } : {}),
			...(paintId ? { paint: paintId } : {}),
			...(pose ? { pose } : {}),
		};
	}
	for (const key of Object.keys(look) as (keyof CardLook)[]) {
		if (look[key] === undefined) {
			delete look[key];
		}
	}
	return look;
}
