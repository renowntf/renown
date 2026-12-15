// Gift wrap for the cake friends send on a birthday.
//
// A friend picks a paper, and their slice arrives as a wrapped parcel with
// their name on the tag. The birthday merc unwraps it to put the slice on
// their cake. The paper is for show only: the XP of a slice is owed the
// moment it is sent, wrapped or not, so nobody loses XP by leaving a parcel
// closed.
//
// The papers are TF2's own: the two team colours, Mann Co.'s brown shipping
// paper and Australium foil.

export const CAKE_WRAPS = ["red", "blu", "mannco", "australium"] as const;

export type CakeWrap = (typeof CAKE_WRAPS)[number];

/** The paper a slice wears when the sender picks none. */
export const DEFAULT_CAKE_WRAP: CakeWrap = "red";

export interface CakeWrapPaper {
	/** The paper's name on the picker. */
	label: string;
	/** What it looks like, read as a line. */
	what: string;
}

export const CAKE_WRAP_PAPERS: Readonly<Record<CakeWrap, CakeWrapPaper>> = {
	australium: {
		label: "Australium foil",
		what: "Gold foil with a RED ribbon.",
	},
	blu: {
		label: "BLU paper",
		what: "Builders League United blue with a cream ribbon.",
	},
	mannco: {
		label: "Mann Co. brown paper",
		what: "Shipping paper and string, straight from the crate room.",
	},
	red: {
		label: "RED paper",
		what: "Reliable Excavation Demolition red with a cream ribbon.",
	},
};

/** A paper as it can be stored, or null when it is not one of ours. */
export function cleanCakeWrap(value: unknown): CakeWrap | null {
	return typeof value === "string" &&
		(CAKE_WRAPS as readonly string[]).includes(value)
		? (value as CakeWrap)
		: null;
}

/** Whether a slice is still a closed parcel. A slice sent before gift wrap
 *  has no paper, and is already on the cake. */
export function isWrapped(slice: {
	unwrappedAt: string | null;
	wrap: CakeWrap | null;
}): boolean {
	return slice.wrap !== null && slice.unwrappedAt === null;
}

/** How many of a cake's slices are still closed parcels. */
export function wrappedSlices(
	cake: readonly { unwrappedAt: string | null; wrap: CakeWrap | null }[]
): number {
	return cake.filter(isWrapped).length;
}
