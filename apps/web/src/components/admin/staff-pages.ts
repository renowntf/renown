// A long staff list a page at a time. "Show more" opens the next page, and
// every read asks for all the open pages again, so a row that somebody else
// answered is gone from each of them. No markup.

/** One answer of a list. `next` is null on the last page. */
export interface StaffPage {
	items: readonly { id: string }[];
	next: string | null;
}

export type PageAnswer<P> = { data: P } | { error: string };

/** The address of the page behind `after`, or of the first page. */
export function pagePath(path: string, after: string | null): string {
	if (after === null) {
		return path;
	}
	const mark = path.includes("?") ? "&" : "?";
	return `${path}${mark}after=${encodeURIComponent(after)}`;
}

/** The first `pages` pages as one list. A row that is on two of them, because
 * it moved between the two reads, stays where it was. */
export async function readStaffPages<P extends StaffPage>(
	readPage: (after: string | null) => Promise<PageAnswer<P>>,
	pages: number
): Promise<PageAnswer<P>> {
	const first = await readPage(null);
	if ("error" in first) {
		return first;
	}
	let shown = first.data;
	for (let page = 1; page < pages && shown.next !== null; page++) {
		const more = await readPage(shown.next);
		if ("error" in more) {
			return more;
		}
		const known = new Set(shown.items.map((item) => item.id));
		shown = {
			...more.data,
			items: [
				...shown.items,
				...more.data.items.filter((item) => !known.has(item.id)),
			],
		};
	}
	return { data: shown };
}
