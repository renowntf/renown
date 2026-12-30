/** The parts of a search hit that say where it leads. */
interface Hit {
	external?: boolean;
	type: string;
	url?: string;
}

/** True when picking `hit` moves this tab to another address than `href`. */
export function leavesFor(hit: Hit, href: string): boolean {
	return (
		hit.type !== "action" &&
		!hit.external &&
		typeof hit.url === "string" &&
		new URL(hit.url, href).href !== href
	);
}

/** True for Enter on a button. The search dialog takes every Enter for the
 * marked hit, so the button the visitor tabbed to would not be pressed. */
export function pressesButton(event: {
	key: string;
	target: unknown;
}): boolean {
	const target = event.target as {
		closest?: (selector: string) => unknown;
	} | null;
	return (
		event.key === "Enter" &&
		typeof target?.closest === "function" &&
		Boolean(target.closest("button, a[href]"))
	);
}
