/** The ticket number of an address, or null when it is not one. */
export function ticketNumber(value: unknown): number | null {
	return typeof value === "string" && /^[1-9]\d{0,8}$/.test(value)
		? Number(value)
		: null;
}
