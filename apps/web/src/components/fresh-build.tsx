"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { BUILD_ID } from "@/lib/build-id";
import {
	claimReload,
	deployedBuild,
	isBuiltCodeUrl,
	isEditable,
	isStaleCodeError,
	type ReloadReason,
	shouldReloadNow,
} from "@/lib/fresh-build";

// Keeps an open page on the deployed build (rules in lib/fresh-build.ts):
//
// - It asks /version.json which build is deployed when the tab is shown
//   again, when the window gets focus, every few minutes and once at the
//   start. A different build waits for a safe moment, then the page loads
//   again, once per build: the player sees nothing until then.
// - A chunk of code that is gone from the site (the page is older than the
//   deploy) loads the page again at once, once per build.
// - The service worker that replaced the first one, which kept art of an
//   older deploy, asks for one more load (public/sw/worker.js).
//
// Off in development, where the dev server reloads by itself.

/** How often an open tab asks which build is deployed. */
const CHECK_EVERY_MS = 5 * 60_000;
/** A page this young may load again at once: the player has barely started. */
const JUST_LOADED_MS = 20_000;

/** Screens that are in the queue or have a match on the way, by count. */
let holds = 0;

/**
 * Keeps a waiting reload off while `held` is true: the queue, a found match,
 * a server that is ready to join.
 */
export function useQuietReloadHold(held: boolean): void {
	useEffect(() => {
		if (!held) {
			return;
		}
		holds += 1;
		return () => {
			holds -= 1;
		};
	}, [held]);
}

/** Loads the page again unless it already did for this reason and build. */
function reloadOnce(reason: ReloadReason): void {
	if (claimReload(window.sessionStorage, reason)) {
		window.location.reload();
	}
}

/** Whether a waiting reload may happen now (lib/fresh-build.ts). */
function safeNow(navigated: boolean, loadedAt: number): boolean {
	return shouldReloadNow({
		editing: isEditable(document.activeElement as HTMLElement | null),
		held: holds > 0,
		hidden:
			document.visibilityState === "hidden" ||
			Date.now() - loadedAt < JUST_LOADED_MS,
		navigated,
	});
}

/** The file of a script or style element that failed to load, or null. */
function fileOf(target: EventTarget | null): string | null {
	if (target instanceof HTMLScriptElement) {
		return target.src;
	}
	if (target instanceof HTMLLinkElement) {
		return target.href;
	}
	return null;
}

export function FreshBuild() {
	const pathname = usePathname();
	/** The reload that waits for a safe moment, if any. */
	const waiting = useRef<ReloadReason | null>(null);
	const loadedAt = useRef(0);
	const lastPath = useRef(pathname);
	/** Tries the waiting reload after a route change (set while mounted). */
	const tryWaitingOnRoute = useRef<(() => void) | null>(null);

	useEffect(() => {
		if (process.env.NODE_ENV !== "production") {
			return;
		}
		loadedAt.current = Date.now();
		const tryWaiting = (navigated: boolean) => {
			if (waiting.current && safeNow(navigated, loadedAt.current)) {
				reloadOnce(waiting.current);
			}
		};
		const wait = (reason: ReloadReason) => {
			waiting.current = reason;
			tryWaiting(false);
		};
		const check = () => {
			fetch("/version.json", { cache: "no-store" })
				.then((response) => (response.ok ? response.json() : null))
				.then((answer: unknown) => {
					const build = deployedBuild(answer);
					if (build && build !== BUILD_ID) {
						wait({ build, kind: "deploy" });
					}
				})
				.catch(() => undefined);
		};
		const onStaleCode = () =>
			reloadOnce({ build: BUILD_ID, kind: "stale-code" });
		const onError = (event: ErrorEvent | Event) => {
			const failedFile = fileOf(event.target);
			if (
				(failedFile && isBuiltCodeUrl(failedFile, window.location.origin)) ||
				(event instanceof ErrorEvent &&
					(isStaleCodeError(event.error) || isStaleCodeError(event.message)))
			) {
				onStaleCode();
			}
		};
		const onRejection = (event: PromiseRejectionEvent) => {
			if (isStaleCodeError(event.reason)) {
				onStaleCode();
			}
		};
		const onVisibility = () => {
			if (document.visibilityState === "visible") {
				check();
			} else {
				tryWaiting(false);
			}
		};
		const onWorker = (event: MessageEvent) => {
			const data = event.data as { build?: unknown; type?: unknown } | null;
			if (data?.type === "replaced-legacy" && typeof data.build === "string") {
				wait({ build: data.build, kind: "old-worker" });
			}
		};
		// Capture: a script or style that fails to load does not bubble.
		window.addEventListener("error", onError, true);
		window.addEventListener("unhandledrejection", onRejection);
		window.addEventListener("focus", check);
		document.addEventListener("visibilitychange", onVisibility);
		const worker =
			"serviceWorker" in navigator ? navigator.serviceWorker : null;
		worker?.addEventListener("message", onWorker);
		worker?.startMessages();
		const timer = window.setInterval(check, CHECK_EVERY_MS);
		check();
		tryWaitingOnRoute.current = () => tryWaiting(true);
		return () => {
			window.removeEventListener("error", onError, true);
			window.removeEventListener("unhandledrejection", onRejection);
			window.removeEventListener("focus", check);
			document.removeEventListener("visibilitychange", onVisibility);
			worker?.removeEventListener("message", onWorker);
			window.clearInterval(timer);
			tryWaitingOnRoute.current = null;
		};
	}, []);

	// Another screen: the new build loads it in full instead of in place.
	useEffect(() => {
		if (lastPath.current === pathname) {
			return;
		}
		lastPath.current = pathname;
		tryWaitingOnRoute.current?.();
	}, [pathname]);

	return null;
}
