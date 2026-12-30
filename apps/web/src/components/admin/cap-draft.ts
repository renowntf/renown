// The field of the server cap. The page reads the cap again every few seconds,
// so the field follows it until somebody types, and a typed number remembers
// the cap it was typed over. No markup.

export interface CapDraft {
	/** The cap in force when the typing began. */
	from: number;
	typed: string;
}

/** What the field holds: the draft, or the cap in force without one. */
export function capField(draft: CapDraft | null, maxActive: number): CapDraft {
	return draft ?? { from: maxActive, typed: String(maxActive) };
}
