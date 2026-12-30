// An Android phone (the emulator of signed-in.yml) for the notification
// check: its own Google Chrome, which finds this run's API under the live
// one's name, driven over the browser's debugging socket through adb.

import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { sleep } from "bun";

import { connectChrome, type Driver } from "../push-check-chrome";
import { NO_COUNTERS } from "../site-shots-counters.mjs";
import { API_HOST, TLS_PORT } from "./stack";

const CHROME = "com.android.chrome";
const DEBUG_PORT = 9333;
const START_TRIES = 60;
const START_PAUSE_MS = 2000;
const MAX_PICTURE = 64 * 1024 * 1024;

export function adb(...args: string[]): Buffer {
	const { status, stderr, stdout } = spawnSync("adb", args, {
		maxBuffer: MAX_PICTURE,
		timeout: 60_000,
	});
	if (status !== 0) {
		throw new Error(`adb ${args.join(" ")}: ${stderr}`);
	}
	return stdout;
}

/** A picture of the phone's screen. */
export function phonePicture(path: string): void {
	writeFileSync(path, adb("exec-out", "screencap", "-p"));
}

/** Pulls the list of notifications down, or puts it back up. */
export async function shade(open: boolean): Promise<void> {
	adb("shell", "cmd", "statusbar", open ? "expand-notifications" : "collapse");
	await sleep(START_PAUSE_MS);
}

/** Whether Android itself lists a notification of Chrome with this text. */
export function androidShows(text: string): boolean {
	return adb("shell", "dumpsys", "notification", "--noredact")
		.toString()
		.includes(text);
}

/** Starts the phone's Chrome. This phone is thrown away after the run and
 * opens renown.tf only, so it may take the run's own certificate. */
export async function startPhoneChrome(): Promise<Driver> {
	adb("reverse", `tcp:${TLS_PORT}`, `tcp:${TLS_PORT}`);
	const flags = [
		"_",
		"--disable-fre",
		"--no-first-run",
		"--no-default-browser-check",
		"--ignore-certificate-errors",
		// The emulator dies on a page's 3D scenes: this check needs none.
		"--disable-3d-apis",
		"--disable-gpu-rasterization",
		"--disable-features=LocalNetworkAccessChecks,Vulkan,DefaultANGLEVulkan,WebGPU",
		// One flag in one pair of quotes, or the phone's Chrome loses a rule.
		`--host-resolver-rules="MAP ${API_HOST}:443 127.0.0.1:${TLS_PORT}, ${NO_COUNTERS}"`,
	].join(" ");
	adb("shell", `echo '${flags}' > /data/local/tmp/chrome-command-line`);
	adb("shell", "am", "set-debug-app", "--persistent", CHROME);
	adb("shell", "am", "force-stop", CHROME);
	adb("shell", "pm", "grant", CHROME, "android.permission.POST_NOTIFICATIONS");
	adb(
		"shell",
		`am start -n ${CHROME}/com.google.android.apps.chrome.Main -a android.intent.action.VIEW -d about:blank`
	);
	adb("forward", `tcp:${DEBUG_PORT}`, "localabstract:chrome_devtools_remote");
	for (let i = 0; i < START_TRIES; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until Chrome is up.
		await sleep(START_PAUSE_MS);
		const answer = await fetch(
			`http://127.0.0.1:${DEBUG_PORT}/json/version`
		).then(
			(response) => response.json() as Promise<Record<string, string>>,
			() => null
		);
		if (answer?.webSocketDebuggerUrl) {
			return await connectChrome(answer.webSocketDebuggerUrl);
		}
	}
	throw new Error("Chrome did not start on the phone");
}
