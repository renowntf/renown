import {
	COSMETIC_CATALOG,
	type CosmeticItem,
	cosmeticItem,
	isCosmeticSlot,
} from "@renown/game-data";

import {
	AUTOCOMPLETE_MAX,
	callerOf,
	focusedOption,
	type Interaction,
	type InteractionResponse,
	optionsOf,
	ResponseType,
} from "./discord-api";
import {
	barsEmbed,
	equippedEmbed,
	itemName,
	lockerEmbed,
	unequippedEmbed,
} from "./locker-embeds";
import { resolvePlayer } from "./player";
import {
	type BotContext,
	LINK_FIRST,
	refusal,
	reply,
	UNAVAILABLE,
} from "./reply";

// /locker, /equip, /unequip and /bars. Equipping goes through the same rules
// as the site Locker (cosmetics-store.ts equipCosmetic via the data port):
// only an owned or free item, only in its own slot. /equip, /unequip and
// /bars need the caller's linked Steam account (/link); without one they
// answer LINK_FIRST. /bars shows only the caller's own balance, to them only,
// as the site shows bars only to the signed-in merc.

export async function lockerCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const resolved = await resolvePlayer(
		ctx.data,
		optionsOf(interaction).player,
		callerOf(interaction)?.id ?? null
	);
	if (!resolved.ok) {
		return refusal(resolved.message);
	}
	const view = await ctx.data.locker(resolved.merc);
	// Items are the merc's own business: only the caller sees a Locker.
	return view
		? reply([lockerEmbed(view, ctx.siteUrl)], { ephemeral: true })
		: refusal(UNAVAILABLE);
}

/** The caller's linked Steam account, or null. */
async function linkedCaller(
	interaction: Interaction,
	ctx: BotContext
): Promise<string | null> {
	const caller = callerOf(interaction);
	return caller ? await ctx.data.linkedSteamId(caller.id) : null;
}

function normal(text: string): string {
	return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export type ItemMatch =
	| { kind: "one"; item: CosmeticItem }
	| { kind: "many"; items: CosmeticItem[] }
	| { kind: "none" };

/**
 * The item the caller means: an exact id or name anywhere in the catalog,
 * else the one owned wearable item whose name holds the words typed.
 */
export function matchItem(text: string, owned: readonly string[]): ItemMatch {
	const wanted = normal(text);
	if (!wanted) {
		return { kind: "none" };
	}
	const byId = cosmeticItem(text.trim());
	if (byId) {
		return { item: byId, kind: "one" };
	}
	const exact = COSMETIC_CATALOG.filter(
		(item) => normal(item.name) === wanted || normal(itemName(item)) === wanted
	);
	const ownedExact = exact.filter((item) => owned.includes(item.id));
	if (ownedExact.length === 1 && ownedExact[0]) {
		return { item: ownedExact[0], kind: "one" };
	}
	if (exact.length === 1 && exact[0]) {
		return { item: exact[0], kind: "one" };
	}
	const near = owned.flatMap((id) => {
		const item = cosmeticItem(id);
		return item &&
			isCosmeticSlot(item.kind) &&
			normal(itemName(item)).includes(wanted)
			? [item]
			: [];
	});
	if (near.length === 1 && near[0]) {
		return { item: near[0], kind: "one" };
	}
	return near.length > 1 ? { items: near, kind: "many" } : { kind: "none" };
}

export async function equipCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const steamId = await linkedCaller(interaction, ctx);
	if (!steamId) {
		return refusal(LINK_FIRST);
	}
	const text = String(optionsOf(interaction).item ?? "");
	const locker = await ctx.data.ownLocker(steamId);
	if (!locker) {
		return refusal(UNAVAILABLE);
	}
	const match = matchItem(text, locker.owned);
	if (match.kind === "none") {
		return refusal("No item by that name in your Locker.");
	}
	if (match.kind === "many") {
		const names = match.items.slice(0, 5).map((item) => itemName(item));
		return refusal(
			`Which one? ${names.join(", ")}${match.items.length > 5 ? ", ..." : ""}`
		);
	}
	const { item } = match;
	if (!isCosmeticSlot(item.kind)) {
		return refusal(`${itemName(item)} is not something you wear.`);
	}
	if (!locker.owned.includes(item.id) && item.source.kind !== "free") {
		return refusal(`${itemName(item)} is not in your Locker yet.`);
	}
	const result = await ctx.data.equip(steamId, item.kind, item.id);
	if (!result.ok) {
		return refusal(result.error);
	}
	return reply([equippedEmbed(item, ctx.siteUrl)], { ephemeral: true });
}

export async function unequipCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const steamId = await linkedCaller(interaction, ctx);
	if (!steamId) {
		return refusal(LINK_FIRST);
	}
	const slot = optionsOf(interaction).slot;
	if (!isCosmeticSlot(slot)) {
		return refusal("No such slot.");
	}
	const result = await ctx.data.equip(steamId, slot, null);
	if (!result.ok) {
		return refusal(result.error);
	}
	return reply([unequippedEmbed(slot, ctx.siteUrl)], {
		ephemeral: true,
	});
}

export async function barsCommand(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const steamId = await linkedCaller(interaction, ctx);
	if (!steamId) {
		return refusal(LINK_FIRST);
	}
	const locker = await ctx.data.ownLocker(steamId);
	if (!locker) {
		return refusal(UNAVAILABLE);
	}
	return reply([barsEmbed(locker.bars, ctx.siteUrl)], { ephemeral: true });
}

/** /equip's item list as the caller types: their own wearable items. */
export async function equipAutocomplete(
	interaction: Interaction,
	ctx: BotContext
): Promise<InteractionResponse> {
	const empty: InteractionResponse = {
		data: { choices: [] },
		type: ResponseType.AutocompleteResult,
	};
	const focused = focusedOption(interaction);
	if (focused?.name !== "item") {
		return empty;
	}
	const steamId = await linkedCaller(interaction, ctx);
	const locker = steamId ? await ctx.data.ownLocker(steamId) : null;
	if (!locker) {
		return empty;
	}
	const typed = normal(focused.value);
	const choices = locker.owned
		.flatMap((id) => {
			const item = cosmeticItem(id);
			return item &&
				isCosmeticSlot(item.kind) &&
				normal(itemName(item)).includes(typed)
				? [{ name: itemName(item).slice(0, 100), value: item.id }]
				: [];
		})
		.slice(0, AUTOCOMPLETE_MAX);
	return { data: { choices }, type: ResponseType.AutocompleteResult };
}
