// The building blocks every template is made of. Each block renders an HTML
// table row and its plain-text twin at the same time, so the two versions of
// an email never drift apart.
//
// Email HTML rules kept here: table layout, inline styles in the light
// colours, bgcolor attributes for clients that drop CSS backgrounds, classes
// for the dark-mode swap, a 580px letter, no web fonts that anything depends
// on, no scripts, absolute image URLs with alt text.

// The blocks live in kit/: palette, text (safe strings, numbers and words),
// parts (rows, tones, inline text) and blocks. This file is their one entry.

export {
	bar,
	bullets,
	button,
	codePlate,
	facts,
	hero,
	inset,
	label,
	media,
	para,
	plate,
	raw,
	rule,
	type Stat,
	sheet,
	spacer,
	stats,
} from "./kit/blocks";
export {
	type LedgerRow,
	type LedgerTotal,
	ledger,
	linkBox,
} from "./kit/ledger";
export {
	C,
	CLASS_NAMES,
	COIN_COLOURS,
	COIN_LABELS,
	DARK,
	FONT_BODY,
	FONT_HEAD,
	FONT_LABEL,
	GAME_GOLD,
	gameColourRules,
	QUALITY_COLOURS,
	QUALITY_LABELS,
	type Tint,
	tint,
} from "./kit/palette";
export {
	anchor,
	colour,
	type Inline,
	inline,
	type Part,
	parts,
	type Tone,
	toneStyle,
} from "./kit/parts";
export {
	asset,
	bars,
	dollars,
	duration,
	esc,
	host,
	link,
	maskAddress,
	num,
	ordinal,
	plural,
	recipient,
	runTime,
	securityLink,
	seg,
	whenUtc,
} from "./kit/text";
