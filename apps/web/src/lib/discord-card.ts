import { z } from "zod";

import type { OgCardInput } from "./og";

// The Discord bot's picture cards (app/discord/card/route.tsx): the API's
// words for one card (GET /api/discord/card, apps/discord/src/cards.ts), read
// and checked here, then drawn in the share card look (og.tsx).

/** The address keys a card is chosen by; anything else is dropped. The API
 *  does not read `v`: it changes with the card (card-request.ts), so the copy
 *  the site keeps of an answer (server-api.ts) never shows an older look. */
const CARD_KEYS = [
	"kind",
	"steam",
	"class",
	"board",
	"country",
	"weapon",
	"mission",
	"map",
	"v",
] as const;

/** The API path for the card an address asks for, or null without a kind. */
export function cardApiPath(params: URLSearchParams): string | null {
	const kept = new URLSearchParams();
	for (const key of CARD_KEYS) {
		const value = params.get(key);
		if (value && value.length <= 96) {
			kept.set(key, value);
		}
	}
	return kept.has("kind") ? `/api/discord/card?${kept.toString()}` : null;
}

const text = (max: number) => z.string().max(max);

const cardSchema = z.object({
	kicker: text(64),
	lines: z.array(text(96)).max(2).optional(),
	portrait: z
		.string()
		.regex(/^\/assets\/[a-z0-9/_-]+\.png$/)
		.optional(),
	rows: z
		.array(
			z.object({
				country: z
					.string()
					.regex(/^[A-Z]{2}$/)
					.optional(),
				name: text(48),
				place: z.number().int().min(1).max(100_000),
				value: text(32),
			})
		)
		.max(10)
		.optional(),
	stats: z
		.array(z.object({ label: text(32), value: text(24) }))
		.max(4)
		.optional(),
	title: text(64),
});

/** The API's card as the share card draws it, or null when it is not one. */
export function parseCard(value: unknown): OgCardInput | null {
	const checked = cardSchema.safeParse(value);
	return checked.success ? checked.data : null;
}
