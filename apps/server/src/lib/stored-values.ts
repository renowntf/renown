// Reading stored documents defensively: a field may be missing or hold
// anything after a schema change, so every store reads it through these.

/** A plain object (not null, not an array). */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A positive whole number, or 0 for anything else. */
export function whole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}
