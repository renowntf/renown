// A modifier's tag (owner, 13 Dec 2026): every modifier has its own colour
// and its own glyph, and the words and the glyph are a darker shade of the
// tag's own colour, so two modifiers side by side never read as the same
// thing. The colours are in styles/modifier-tag.css, keyed by data-mod; the
// glyphs are in modifier-glyphs.tsx. The board's bands, the order sheet, the
// live board, the Modifiers sheet and the "?" card all draw it from here.

import type { ModifierDefinition, ModifierId } from "@renown/game-data";

import { MODIFIER_GLYPHS, type ModifierLook } from "./modifier-glyphs";

import "../../styles/modifier-tag.css";

/** The colour and glyph a modifier wears: its own id, or "bots" for any of
 * the Bot Multiplier steps. */
export function modifierLook(id: ModifierId): ModifierLook {
	return id.startsWith("bots_") ? "bots" : (id as ModifierLook);
}

export function ModifierGlyph({ id }: { id: ModifierId }) {
	return (
		<svg aria-hidden="true" className="rn-mod__glyph" viewBox="0 0 24 24">
			{MODIFIER_GLYPHS[modifierLook(id)]}
		</svg>
	);
}

export function ModifierTag({ modifier }: { modifier: ModifierDefinition }) {
	return (
		<span
			className="rn-tag rn-mod"
			data-mod={modifierLook(modifier.id)}
			title={modifier.description}
		>
			<ModifierGlyph id={modifier.id} />
			{modifier.label}
		</span>
	);
}
