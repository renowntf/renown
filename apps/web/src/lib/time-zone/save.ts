// Saves the time zone an account picked. Without a connection the call throws
// instead of answering with an error; both mean that nothing was saved.

type UpdateUser = (change: {
	timeZone: string | null;
}) => Promise<{ error: unknown }>;

/** True once the account holds the zone; null is Auto. */
export async function saveTimeZone(
	update: UpdateUser,
	timeZone: string | null
): Promise<boolean> {
	try {
		const { error } = await update({ timeZone });
		return !error;
	} catch {
		return false;
	}
}
