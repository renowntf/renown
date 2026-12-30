// A part of the page that loads late can bring a stylesheet of its own. Next
// hands that sheet to React at once, and React then shows no change at all,
// on the whole page, until the sheet is in: a letter typed in that time goes
// back out of its field. Here the sheet loads first, and React finds it in
// the page. Nothing waits longer: the late part always waited for its sheet.

type LoadStyle = (href: string) => Promise<void>;

/** What this uses of the page's window; Next puts the function there. */
export interface StyleWindow {
	_N_E_STYLE_LOAD?: LoadStyle;
	document: Document;
}

/** The group that React and Next keep the site's stylesheets in. */
const SHEETS = 'link[rel="stylesheet"][data-precedence="next"]';

/** Puts a stylesheet after the others and waits until it is in, or failed. */
function loadSheet(page: Document, href: string): Promise<void> {
	const sheets = [...page.querySelectorAll<HTMLLinkElement>(SHEETS)];
	if (sheets.some((sheet) => sheet.getAttribute("href") === href)) {
		return Promise.resolve();
	}
	return new Promise((done) => {
		const link = page.createElement("link");
		link.rel = "stylesheet";
		link.dataset.precedence = "next";
		link.onload = () => done();
		link.onerror = () => {
			// Next asks for it once more and reports it, as it always did.
			link.remove();
			done();
		};
		link.setAttribute("href", href);
		const last = sheets.at(-1);
		if (last) {
			last.after(link);
		} else {
			page.head.append(link);
		}
	});
}

/** Loads each late stylesheet before Next hands it to React. */
export function loadStylesFirst(win: StyleWindow): void {
	const hand = win._N_E_STYLE_LOAD;
	if (!hand) {
		return;
	}
	win._N_E_STYLE_LOAD = async (href) => {
		await loadSheet(win.document, href);
		await hand(href);
	};
}
