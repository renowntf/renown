// Small number and shape checks every rules file uses on input it did not
// make (sync bodies, stored rows, Admin config). Keep this file the same in
// both worktrees.

/** A count from untrusted input: a positive finite number, floored, else 0. */
export function positiveWhole(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? Math.floor(value)
		: 0;
}

/** A plain object (not null, not an array). */
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** "1,200": the same on every runtime, unlike toLocaleString. */
export function groupThousands(value: number): string {
	return String(Math.floor(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** A whole number from min to max, both included. */
export function isWholeIn(
	value: unknown,
	min: number,
	max: number
): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= min &&
		value <= max
	);
}

/** A finite number from min to max, both included. */
export function isNumberIn(
	value: unknown,
	min: number,
	max: number
): value is number {
	return (
		typeof value === "number" &&
		Number.isFinite(value) &&
		value >= min &&
		value <= max
	);
}
