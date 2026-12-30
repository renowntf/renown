// The merc at the desk, for push-check.ts: takes a picture of the screen while
// the notification shows and clicks it with the mouse. Windows does both in
// push-check-click.ps1, Linux with scrot and xdotool.

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { sleep } from "bun";

import type { Popup } from "./push-check-chrome";

const READY_MS = 30_000;
const CLICK_MS = 45_000;
const COMMAND_MS = 10_000;
/** The popup slides in first. */
const SLIDE_MS = 1000;
/** A spot on the text of Chrome's own popup, from the screen's lower right
 * corner. push-check-click.ps1 has the same. */
const CORNER = { x: 200, y: 45 };

export interface Clicked {
	/** The mouse was pressed on the notification. */
	clicked: boolean;
	/** What Windows started Chrome with for this click. Not for the log. */
	launchId: string | null;
	notes: string[];
}

export interface Desk {
	click: () => Promise<Clicked>;
	close: () => void;
}

function run(command: string, args: string[]): string | null {
	const { status, stdout } = spawnSync(command, args, {
		encoding: "utf8",
		timeout: COMMAND_MS,
	});
	return status === 0 ? stdout : null;
}

function linuxDesk(picture: string): Desk {
	return {
		async click() {
			await sleep(SLIDE_MS);
			run("scrot", ["--overwrite", picture]);
			const [width, height] = (run("xdotool", ["getdisplaygeometry"]) ?? "")
				.trim()
				.split(" ")
				.map(Number);
			if (!(width && height)) {
				return { clicked: false, launchId: null, notes: ["No screen to click"] };
			}
			const pressed = run("xdotool", [
				"mousemove",
				String(width - CORNER.x),
				String(height - CORNER.y),
				"sleep",
				"0.3",
				"click",
				"1",
			]);
			return { clicked: pressed !== null, launchId: null, notes: [] };
		},
		close: () => undefined,
	};
}

/** Starts the helper before the message goes out: it needs seconds to load,
 * and a Windows notification stays for about five. */
async function windowsDesk(
	title: string,
	picture: string,
	popup: Popup
): Promise<Desk> {
	const helper = spawn(
		"powershell.exe",
		[
			"-NoProfile",
			"-ExecutionPolicy",
			"Bypass",
			"-File",
			join(import.meta.dir, "push-check-click.ps1"),
			"-Title",
			title,
			"-Picture",
			picture,
			"-Popup",
			popup,
		],
		{ stdio: ["pipe", "pipe", "inherit"] }
	);
	const result: Clicked = { clicked: false, launchId: null, notes: [] };
	const over = new Promise<void>((resolve) => {
		helper.once("error", () => resolve());
		helper.once("close", () => resolve());
	});
	const ready = new Promise<void>((resolve) => {
		createInterface({ input: helper.stdout }).on("line", (line) => {
			const [word, ...rest] = line.trim().split(" ");
			if (word === "ready") {
				resolve();
			} else if (word === "clicked") {
				result.clicked = true;
			} else if (word === "launch") {
				result.launchId = rest.join(" ");
			} else if (word === "note") {
				result.notes.push(rest.join(" "));
			}
		});
	});
	// A helper that does not start leaves a broken pipe: click() says so.
	helper.stdin.on("error", () => undefined);
	const up = await Promise.race([
		ready.then(() => true),
		over.then(() => false),
		sleep(READY_MS).then(() => false),
	]);
	return {
		async click() {
			if (!up) {
				result.notes.push("The Windows helper did not start");
				return result;
			}
			helper.stdin.write("go\n");
			await Promise.race([over, sleep(CLICK_MS)]);
			return result;
		},
		close() {
			helper.kill();
		},
	};
}

export async function startDesk(
	title: string,
	picture: string,
	popup: Popup
): Promise<Desk> {
	return process.platform === "win32"
		? await windowsDesk(title, picture, popup)
		: linuxDesk(picture);
}

/** Says when the picture is missing: that alone fails nothing. */
export function pictureNote(picture: string): string {
	return existsSync(picture)
		? "Picture of the screen with the notification: in the artifact"
		: "No picture of the notification could be taken";
}
