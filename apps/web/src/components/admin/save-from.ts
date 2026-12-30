// A staff form names what it was made from when it saves, and the API refuses
// it when another admin saved something else meanwhile. The form then shows
// what is set now. No markup.

interface Save<T> {
	/** What the form was made from. */
	from: T;
	/** What is saved now; null when that could not be read. */
	read: () => Promise<T | null>;
	/** The refusal's words, or null when it was saved. */
	save: () => Promise<string | null>;
	to: T;
}

/**
 * Saves a form, and answers what it is made from after that: `to` when it was
 * saved, and what another admin saved when it was refused over that. Refused
 * for another reason it is still `from`, so what was typed stays.
 */
export async function saveFrom<T>({
	from,
	read,
	save,
	to,
}: Save<T>): Promise<{ error: string | null; from: T }> {
	const error = await save();
	if (error === null) {
		return { error, from: to };
	}
	const now = await read();
	return now === null || JSON.stringify(now) === JSON.stringify(from)
		? { error, from }
		: { error, from: now };
}
