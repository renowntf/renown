// Saves the time zone an account picked. Without a connection the call throws
// instead of answering with an error. Either way the zone may be saved and only
// the answer lost, so the account is asked what it holds.

type UpdateUser = (change: {
	timeZone: string | null;
}) => Promise<{ error: unknown }>;

/** What the account holds now; undefined when nobody can say. */
type ReadZone = () => Promise<string | null | undefined>;

export interface SavedZone {
	/** What the account holds; undefined when nobody can say. */
	held: string | null | undefined;
	isSaved: boolean;
}

async function wasTaken(call: () => Promise<{ error: unknown }>) {
	try {
		return !(await call()).error;
	} catch {
		return false;
	}
}

/** Saves the zone; null is Auto. */
export async function saveTimeZone(
	update: UpdateUser,
	read: ReadZone,
	timeZone: string | null
): Promise<SavedZone> {
	if (await wasTaken(() => update({ timeZone }))) {
		return { held: timeZone, isSaved: true };
	}
	const held = await read().catch(() => undefined);
	return { held, isSaved: held === timeZone };
}
