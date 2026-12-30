// What the picture tools run inside a page (site-shots.mjs and
// signed-in/tour.ts): is it still loading, what would a reviewer miss in the
// picture, and the mark that says the merc in it is made up.

/** In the page: says that the merc and the numbers are made up. */
export function stamp() {
	const node = document.createElement("div");
	node.textContent = "TEST DATA";
	node.style.cssText =
		"position:fixed;left:8px;bottom:72px;z-index:2147483647;padding:4px 10px;background:#ffe600;color:#000;font:700 14px/1.2 sans-serif;pointer-events:none";
	document.documentElement.append(node);
}

/** In the page: what a reviewer would miss in a picture. */
export function look() {
	const wide = document.documentElement.clientWidth;
	const label = (node) =>
		`${node.tagName.toLowerCase()} "${(node.getAttribute("aria-label") || node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
	const shown = (node) => {
		const box = node.getBoundingClientRect();
		return box.width > 1 && box.height > 1 && node.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false;
	};
	const small = [];
	const unnamed = [];
	for (const node of document.querySelectorAll("a[href],button,input,select,[role=button],[role=tab]")) {
		if (!shown(node)) {
			continue;
		}
		const box = node.getBoundingClientRect();
		const inText = getComputedStyle(node).display === "inline";
		if (!inText && (box.height < 32 || box.width < 32)) {
			small.push(`${label(node)} ${Math.round(box.width)}x${Math.round(box.height)}`);
		}
		if (node.matches("a,button") && !(node.textContent || "").trim() && !node.getAttribute("aria-label") && !node.querySelector("img[alt]:not([alt='']),svg title,[aria-label]")) {
			unnamed.push(node.outerHTML.slice(0, 120));
		}
	}
	const tiny = new Map();
	const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walk.nextNode()) {
		const text = walk.currentNode.textContent.trim();
		const parent = walk.currentNode.parentElement;
		if (text.length > 1 && parent && shown(parent)) {
			const px = Number.parseFloat(getComputedStyle(parent).fontSize);
			if (px < 12) {
				tiny.set(`${px}px "${text.slice(0, 40)}"`, true);
			}
		}
	}
	return {
		brokenImages: [...document.images].filter((image) => image.complete && image.naturalWidth === 0 && image.src).map((image) => image.src.slice(0, 160)),
		canvases: [...document.querySelectorAll("canvas")].map((node) => `${node.clientWidth}x${node.clientHeight}`),
		headings: [...document.querySelectorAll("h1,h2")].filter(shown).map((node) => `${node.tagName} ${node.textContent.trim().slice(0, 60)}`),
		height: document.documentElement.scrollHeight,
		shift: window.__shift ?? [],
		sideways: document.documentElement.scrollWidth - wide,
		small: small.slice(0, 25),
		tiny: [...tiny.keys()].slice(0, 25),
		title: document.title,
		unnamed: unnamed.slice(0, 10),
	};
}

/** In the page: whether a picture on the screen is still on its way, or a
 * merc's stage still shows the outline that stands in for the model. A squad
 * (squad-lineup.tsx) draws all its mercs on one canvas and marks each; before
 * that it says that it waits, with outlines only. */
export function stillLoading() {
	const onScreen = (node) => {
		const box = node.getBoundingClientRect();
		return (
			box.width > 1 &&
			box.height > 1 &&
			box.bottom > 0 &&
			box.top < window.innerHeight &&
			box.right > 0 &&
			box.left < window.innerWidth
		);
	};
	const late = [...document.images].filter((image) => !image.complete && onScreen(image));
	const stages = [...document.querySelectorAll(".is-loading > canvas")].filter(onScreen);
	const squad = [...document.querySelectorAll(".sq-fig[data-drawn=false]")].filter(
		(merc) => merc.closest(".sq")?.querySelector(".sq__canvas") && onScreen(merc)
	);
	const waiting = [...document.querySelectorAll(".sq[data-mode=wait]")].filter(onScreen);
	return late.length + stages.length + squad.length + waiting.length;
}
