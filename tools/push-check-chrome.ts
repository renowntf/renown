// The Chrome of push-check.ts: Google's own, with a window and a fresh
// temporary profile in which renown.tf may show notifications. Driven over
// the browser's debugging socket, because the check has to look at the site's
// service worker while no page of the site is open (phone-browser.ts drives
// one page).

import { spawn } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sleep } from "bun";

import { NO_COUNTERS } from "./site-shots-counters.mjs";

export const SITE = "https://renown.tf";
/** The site's API is not found by this browser, so nothing the check does, a
 * click included, can reach it. signed-in/push.ts gives it an API of its own.
 * Nor are the visit counters: the check is no visitor. */
const NO_API = [
	`--host-resolver-rules=MAP api.renown.tf ~NOTFOUND, ${NO_COUNTERS}`,
];

const START_MS = 30_000;
const STEP_MS = 150;
const ANSWER_MS = 15_000;
/** Microseconds from 1601, where Chrome's clock starts, to 1970. */
const CHROME_EPOCH = 11_644_473_600_000_000n;

/** Who draws the notification: the system (Windows), or Chrome itself. */
export type Popup = "chrome" | "system";

export interface Target {
	targetId: string;
	type: string;
	url: string;
}

interface Reply {
	error?: { message: string };
	id?: number;
	result?: Record<string, unknown>;
}

/** What the checks ask of a browser, on this machine or on a phone. */
export interface Driver {
	/** Lets the site show notifications, where the profile's setting did not. */
	allow: () => Promise<void>;
	/** Attaches to a page or worker, for `read` and `send`. */
	attach: (targetId: string) => Promise<string>;
	close: () => Promise<void>;
	closeTab: (targetId: string) => Promise<void>;
	open: (url: string) => Promise<string>;
	/** Runs `code` (an expression) in an attached page or worker. */
	read: <T>(session: string, code: string, limitMs?: number) => Promise<T>;
	send: (
		method: string,
		params?: Record<string, unknown>,
		session?: string,
		limitMs?: number
	) => Promise<Record<string, unknown>>;
	/** The open pages and the workers that run. */
	targets: () => Promise<Target[]>;
	version: string;
}

export interface Chrome extends Driver {
	/** Hands this browser a click on a Windows notification. */
	handClick: (launchId: string) => void;
}

/** Google Chrome on this machine. Never Chromium: it has no push service. */
function chromePath(): string {
	const found = [
		process.env.CHROME,
		"/usr/bin/google-chrome",
		"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
	].find((path) => path && existsSync(path));
	if (!found) {
		throw new Error("No Google Chrome here (set CHROME)");
	}
	return found;
}

/** A new profile in which the merc has allowed the site's notifications. */
function freshProfile(): string {
	const folder = mkdtempSync(join(tmpdir(), "renown-push-"));
	mkdirSync(join(folder, "Default"));
	writeFileSync(
		join(folder, "Default", "Preferences"),
		JSON.stringify({
			profile: {
				content_settings: {
					exceptions: {
						notifications: {
							[`${SITE}:443,*`]: {
								last_modified: String(
									BigInt(Date.now()) * 1000n + CHROME_EPOCH
								),
								setting: 1,
							},
						},
					},
				},
			},
		})
	);
	return folder;
}

function flags(
	folder: string,
	popup: Popup,
	api: readonly string[]
): string[] {
	const off = [
		...(popup === "chrome" ? ["NativeNotifications"] : []),
		// A public page may ask this machine, where signed-in/push.ts has the API.
		...(api === NO_API ? [] : ["LocalNetworkAccessChecks"]),
	];
	return [
		"--remote-debugging-port=0",
		`--user-data-dir=${folder}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--window-position=0,0",
		"--window-size=900,700",
		...api,
		...(off.length > 0 ? [`--disable-features=${off.join(",")}`] : []),
		...(process.platform === "win32"
			? ["--do-not-de-elevate"]
			: ["--no-sandbox", "--disable-dev-shm-usage", "--password-store=basic"]),
		"about:blank",
	];
}

/** The address of the browser's debugging socket, once it is up. */
async function socketAddress(folder: string): Promise<string> {
	const file = join(folder, "DevToolsActivePort");
	for (const end = Date.now() + START_MS; Date.now() < end; ) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until Chrome is up.
		await sleep(STEP_MS);
		// Chrome may still be writing it, so both lines have to be there.
		const [port, path] = existsSync(file)
			? readFileSync(file, "utf8").split("\n")
			: [];
		if (port && path) {
			return `ws://127.0.0.1:${port.trim()}${path.trim()}`;
		}
	}
	throw new Error("Chrome did not start");
}

/** The browser at the other end of a debugging socket. */
export async function connectChrome(address: string): Promise<Driver> {
	const socket = new WebSocket(address);
	await new Promise((resolve, reject) => {
		socket.addEventListener("open", resolve, { once: true });
		socket.addEventListener(
			"error",
			() => reject(new Error("Chrome's debugging socket did not open")),
			{ once: true }
		);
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

	const send: Driver["send"] = async (
		method,
		params = {},
		sessionId,
		limitMs = ANSWER_MS
	) => {
		sent += 1;
		const id = sent;
		// A worker that stops answers nothing, so every question has a limit.
		const reply = await new Promise<Reply>((resolve) => {
			const timer = setTimeout(() => {
				waiting.delete(id);
				resolve({ error: { message: "no answer in time" } });
			}, limitMs);
			waiting.set(id, (answer) => {
				clearTimeout(timer);
				resolve(answer);
			});
			socket.send(
				JSON.stringify({
					id,
					method,
					params,
					...(sessionId ? { sessionId } : {}),
				})
			);
		});
		if (reply.error) {
			throw new Error(`${method}: ${reply.error.message}`);
		}
		return reply.result ?? {};
	};

	const { product } = await send("Browser.getVersion");
	return {
		async allow() {
			await send("Browser.grantPermissions", {
				origin: SITE,
				permissions: ["notifications"],
			});
		},
		async attach(targetId) {
			const { sessionId } = await send("Target.attachToTarget", {
				flatten: true,
				targetId,
			});
			return String(sessionId);
		},
		async close() {
			await send("Browser.close").catch(() => undefined);
			socket.close();
		},
		async closeTab(targetId) {
			await send("Target.closeTarget", { targetId });
		},
		async open(url) {
			const { targetId } = await send("Target.createTarget", { url });
			return String(targetId);
		},
		async read<T>(session: string, code: string, limitMs?: number) {
			const { exceptionDetails, result } = (await send(
				"Runtime.evaluate",
				{ awaitPromise: true, expression: code, returnByValue: true },
				session,
				limitMs
			)) as {
				exceptionDetails?: { exception?: { description?: string } };
				result: { value: T };
			};
			if (exceptionDetails) {
				throw new Error(
					exceptionDetails.exception?.description ?? "page error"
				);
			}
			return result.value;
		},
		send,
		async targets() {
			const { targetInfos } = await send("Target.getTargets");
			return targetInfos as Target[];
		},
		version: String(product),
	};
}

export async function startChrome(
	popup: Popup,
	api: readonly string[] = NO_API
): Promise<Chrome> {
	const path = chromePath();
	const folder = freshProfile();
	const chrome = spawn(path, flags(folder, popup, api), { stdio: "ignore" });
	process.once("exit", () => chrome.kill("SIGKILL"));

	const driver = await connectChrome(await socketAddress(folder));
	return {
		...driver,
		async close() {
			await driver.close();
			chrome.kill("SIGKILL");
			try {
				rmSync(folder, {
					force: true,
					maxRetries: 5,
					recursive: true,
					retryDelay: 200,
				});
			} catch {
				// Windows may hold a file for a moment: the machine goes anyway.
			}
		},
		handClick(launchId) {
			spawn(
				path,
				[`--user-data-dir=${folder}`, `--notification-launch-id=${launchId}`],
				{ stdio: "ignore" }
			).unref();
		},
	};
}
