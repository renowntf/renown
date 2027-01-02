// A headless Chrome shaped like a phone (390 x 844, touch), or like any
// other screen, driven over its own debugging socket, so a check needs no
// browser package. Used by phone-drawers.ts and robot-heads-layout.ts.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sleep } from "bun";

export const PHONE = { height: 844, width: 390 };

/** A screen to open the site on: its size in CSS pixels, a touch screen
 * (a phone or a tablet, at twice the pixels) or not, the colour scheme it
 * asks for, and still when it asks for reduced motion. */
export interface Screen {
	height: number;
	mobile: boolean;
	scheme?: "dark" | "light";
	/** How many times slower than this machine the screen's own is. */
	slower?: number;
	still?: boolean;
	width: number;
}
const TRIES = 200;
const STEP_MS = 150;
/** A finger's way is this many moves, over this time. */
const DRAG_STEPS = 12;
const DRAG_MS = 144;

/** The open bottom drawers, the top one last. */
export const OPEN = '[data-mode="drawer"][data-open]';

/** The button or link whose words are `words`, in `within`. */
export function button(words: string, within = "body"): string {
	return `[...document.querySelectorAll('${within} button, ${within} a')].find((el) => el.textContent.trim().endsWith(${JSON.stringify(words)}) && el.getClientRects().length > 0)`;
}

/** True once React runs what `code` finds: until then the page shows it, but
 * a tap or a finger on it does nothing. */
export const awake = (code: string) =>
	`Object.keys(${code}).some((key) => key.startsWith("__reactProps"))`;

export function same(got: unknown, want: unknown, what: string) {
	if (JSON.stringify(got) !== JSON.stringify(want)) {
		throw new Error(
			`${what}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`
		);
	}
}

/** Chrome on this machine: $CHROME, or where Linux installs it. */
function chromePath(): string {
	const found = [
		process.env.CHROME,
		"/usr/bin/google-chrome",
		"/usr/bin/chromium",
	].find((path) => path && existsSync(path));
	if (!found) {
		throw new Error("No Chrome here (set CHROME)");
	}
	return found;
}

interface Reply {
	error?: { message: string };
	id?: number;
	result?: Record<string, unknown>;
}

/** A place on the screen, or a way across it, in px. */
export interface Spot {
	x: number;
	y: number;
}

/** A finger on the screen, until it lets go. It has its own clock, so a busy
 * machine makes no flick a slow drag. */
export interface Finger {
	/** On by `by` px, in `ms`. */
	move: (by: Partial<Spot>, ms: number) => Promise<void>;
	still: (ms: number) => Promise<void>;
	up: () => Promise<void>;
}

export interface Phone {
	/** The phone's Back button. */
	back: () => Promise<void>;
	close: () => void;
	/** A finger pulled by `by` px, from the middle of what is in sight of
	 * `code`, and let go without a flick. `held` ms it first stays still. */
	drag: (
		code: string,
		by: { x?: number; y?: number },
		held?: number
	) => Promise<void>;
	/** Puts a finger down, for a drag in parts. */
	finger: (at: Spot) => Promise<Finger>;
	open: (url: string) => Promise<void>;
	/** Runs `code` (an expression) in the page and gives its value. */
	read: <T>(code: string) => Promise<T>;
	shot: (path: string) => Promise<void>;
	/** A finger tap (a click where the screen has no touch) in the middle of
	 * what `code` finds, once it is there and holds still. */
	tap: (code: string, name: string) => Promise<void>;
	/** Waits until `code` is true in the page. */
	until: (code: string, name: string) => Promise<void>;
	/** Puts the browser in a time zone, for pages opened after it. */
	zone: (name: string) => Promise<void>;
}

export async function startPhone(
	screen: Screen = { ...PHONE, mobile: true }
): Promise<Phone> {
	const folder = mkdtempSync(join(tmpdir(), "renown-phone-"));
	const chrome = spawn(
		chromePath(),
		[
			"--headless=new",
			"--no-sandbox",
			"--disable-dev-shm-usage",
			"--disable-gpu",
			"--hide-scrollbars",
			"--remote-debugging-port=0",
			`--user-data-dir=${folder}`,
			`--window-size=${screen.width},${screen.height}`,
			"about:blank",
		],
		{ stdio: "ignore" }
	);
	const portFile = join(folder, "DevToolsActivePort");
	let port = "";
	for (let i = 0; i < TRIES && !port; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until Chrome is up.
		await sleep(STEP_MS);
		// The file is there a moment before the port is in it (#374).
		port = existsSync(portFile)
			? (/^(\d+)\n/.exec(readFileSync(portFile, "utf8"))?.[1] ?? "")
			: "";
	}
	if (!port) {
		throw new Error("Chrome did not start");
	}
	const pages = (await (
		await fetch(`http://127.0.0.1:${port}/json/list`)
	).json()) as { type: string; webSocketDebuggerUrl: string }[];
	const page = pages.find((entry) => entry.type === "page");
	if (!page) {
		throw new Error("Chrome opened no page");
	}
	const socket = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((resolve, reject) => {
		socket.addEventListener("open", resolve, { once: true });
		socket.addEventListener("error", reject, { once: true });
	});
	let sent = 0;
	const waiting = new Map<number, (reply: Reply) => void>();
	socket.addEventListener("message", (event) => {
		const reply = JSON.parse(String(event.data)) as Reply;
		if (reply.id !== undefined) {
			waiting.get(reply.id)?.(reply);
			waiting.delete(reply.id);
		}
	});
	async function send(method: string, params: Record<string, unknown> = {}) {
		sent += 1;
		const id = sent;
		const reply = await new Promise<Reply>((resolve) => {
			waiting.set(id, resolve);
			socket.send(JSON.stringify({ id, method, params }));
		});
		if (reply.error) {
			throw new Error(`${method}: ${reply.error.message}`);
		}
		return reply.result ?? {};
	}

	await send("Page.enable");
	await send("Runtime.enable");
	await send("Emulation.setDeviceMetricsOverride", {
		deviceScaleFactor: screen.mobile ? 2 : 1,
		height: screen.height,
		mobile: screen.mobile,
		width: screen.width,
	});
	await send("Emulation.setTouchEmulationEnabled", {
		enabled: screen.mobile,
		maxTouchPoints: 5,
	});
	if (screen.slower) {
		await send("Emulation.setCPUThrottlingRate", { rate: screen.slower });
	}
	await send("Emulation.setEmulatedMedia", {
		features: [
			...(screen.scheme
				? [{ name: "prefers-color-scheme", value: screen.scheme }]
				: []),
			...(screen.still
				? [{ name: "prefers-reduced-motion", value: "reduce" }]
				: []),
		],
	});

	async function read<T>(code: string): Promise<T> {
		const { exceptionDetails, result } = (await send("Runtime.evaluate", {
			awaitPromise: true,
			expression: code,
			returnByValue: true,
		})) as {
			exceptionDetails?: { exception?: { description?: string } };
			result: { value: T };
		};
		if (exceptionDetails) {
			throw new Error(exceptionDetails.exception?.description ?? "page error");
		}
		return result.value;
	}
	async function until(code: string, name: string) {
		for (let i = 0; i < TRIES; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: polls until the page is that far.
			if (await read<boolean>(`Boolean(${code})`).catch(() => false)) {
				return;
			}
			await sleep(STEP_MS);
		}
		throw new Error(`Never came: ${name}`);
	}
	async function tap(code: string, name: string) {
		await until(code, name);
		await read(`(${code}).scrollIntoView({ block: "center" })`);
		const where = () =>
			read<{ x: number; y: number }>(
				`(() => { const box = (${code}).getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`
			);
		const covered = async (at: { x: number; y: number }) =>
			!(await read<boolean>(
				`(() => { const el = document.elementFromPoint(${at.x}, ${at.y}); return Boolean(el && (${code}).contains(el)); })()`
			));
		// A drawer that is still sliding in, or one fading out over it, moves
		// or covers the spot for a moment: wait until it holds still and is
		// on top, as a person would before tapping.
		let spot = await where();
		for (let i = 0; i < TRIES; i += 1) {
			// biome-ignore lint/performance/noAwaitInLoops: polls until the drawer holds still.
			await sleep(STEP_MS);
			const next = await where();
			if (next.x === spot.x && next.y === spot.y && !(await covered(spot))) {
				break;
			}
			spot = next;
		}
		if (await covered(spot)) {
			const over = await read<string>(
				`(() => { const el = document.elementFromPoint(${spot.x}, ${spot.y}); return el ? el.closest("[role=dialog], section, li, div")?.outerHTML.slice(0, 300) ?? el.outerHTML.slice(0, 300) : "off the screen"; })()`
			);
			throw new Error(
				`Cannot be tapped, something covers it: ${name}: ${over}`
			);
		}
		if (!screen.mobile) {
			for (const type of ["mousePressed", "mouseReleased"]) {
				// biome-ignore lint/performance/noAwaitInLoops: down, then up.
				await send("Input.dispatchMouseEvent", {
					...spot,
					button: "left",
					clickCount: 1,
					type,
				});
			}
			return;
		}
		await send("Input.dispatchTouchEvent", {
			touchPoints: [spot],
			type: "touchStart",
		});
		await send("Input.dispatchTouchEvent", {
			touchPoints: [],
			type: "touchEnd",
		});
	}
	// One that a failed check left on the screen: the next could not go down.
	let down = false;
	async function finger(from: Spot): Promise<Finger> {
		const touch = (type: string, touchPoints: Spot[], timestamp?: number) =>
			send("Input.dispatchTouchEvent", { timestamp, touchPoints, type });
		let at = from;
		let clock = 0;
		await touch("touchStart", [at]);
		down = true;
		return {
			async move({ x = 0, y = 0 }, ms) {
				clock ||= Date.now();
				const start = at;
				for (let step = 1; step <= DRAG_STEPS; step += 1) {
					const part = step / DRAG_STEPS;
					at = { x: start.x + x * part, y: start.y + y * part };
					clock += ms / DRAG_STEPS;
					// biome-ignore lint/performance/noAwaitInLoops: one finger, one way.
					await touch("touchMove", [at], clock / 1000);
				}
			},
			async still(ms) {
				clock = (clock || Date.now()) + ms;
				await touch("touchMove", [at], clock / 1000);
			},
			async up() {
				down = false;
				await touch("touchEnd", [], clock ? clock / 1000 : undefined);
			},
		};
	}
	async function drag(
		code: string,
		{ x = 0, y = 0 }: { x?: number; y?: number },
		held = 0
	) {
		const from = await read<Spot>(
			`(() => { const box = (${code}).getBoundingClientRect(); const middle = (a, b, most) => (Math.max(0, a) + Math.min(most, b)) / 2; return { x: middle(box.left, box.right, innerWidth), y: middle(box.top, box.bottom, innerHeight) }; })()`
		);
		const one = await finger(from);
		await sleep(held);
		await one.move({ x, y }, DRAG_MS);
		if (x === 0) {
			// Still before it lets go: the distance decides, not the speed.
			await one.still(STEP_MS);
		}
		await one.up();
	}
	return {
		async back() {
			await read("history.back()");
		},
		close() {
			socket.close();
			chrome.kill("SIGKILL");
		},
		drag,
		finger,
		async open(url) {
			if (down) {
				down = false;
				await send("Input.dispatchTouchEvent", {
					touchPoints: [],
					type: "touchCancel",
				});
			}
			await send("Page.navigate", { url });
		},
		read,
		async shot(path) {
			const { data } = await send("Page.captureScreenshot", { format: "png" });
			writeFileSync(path, Buffer.from(String(data), "base64"));
		},
		tap,
		until,
		async zone(name) {
			await send("Emulation.setTimezoneOverride", { timezoneId: name });
		},
	};
}
