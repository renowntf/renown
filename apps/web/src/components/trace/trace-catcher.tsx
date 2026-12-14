"use client";

// Catches what goes wrong in the page and keeps the player's last steps, so a
// report leads staff to what happened (lib/trace). Draws nothing. It keeps:
// each page opened, each button or link pressed (its name, never what a
// field holds), each call to the API with its status and request id (the
// API answers one on every call, x-request-id), and sends uncaught errors
// and rejected promises with all of that.

import { env } from "@renown/env/web";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { reportClientError } from "@/lib/trace/trace-send";
import {
	addCrumb,
	apiCrumbText,
	clickCrumbText,
	noteRequestId,
	sessionStore,
} from "@/lib/trace/trace-trail";

let installed = false;

function apiOrigin(): string | null {
	try {
		return new URL(env.NEXT_PUBLIC_SERVER_URL).origin;
	} catch {
		return null;
	}
}

function requestUrl(input: RequestInfo | URL): URL | null {
	try {
		const raw = input instanceof Request ? input.url : String(input);
		return new URL(raw, window.location.href);
	} catch {
		return null;
	}
}

/** Wraps fetch once, so every API call leaves a step and its request id. */
function watchApiCalls(origin: string) {
	const plain = window.fetch.bind(window);
	const watched = async (
		input: RequestInfo | URL,
		init?: RequestInit
	): Promise<Response> => {
		const url = requestUrl(input);
		if (!url || url.origin !== origin) {
			return plain(input, init);
		}
		const method =
			init?.method ?? (input instanceof Request ? input.method : "GET");
		const store = sessionStore();
		try {
			const response = await plain(input, init);
			const id = response.headers.get("x-request-id");
			if (id) {
				noteRequestId(store, id);
			}
			const text = apiCrumbText(method, url, response.status, id);
			if (text) {
				addCrumb(store, "api", text);
			}
			return response;
		} catch (error) {
			if (!(error instanceof DOMException && error.name === "AbortError")) {
				addCrumb(store, "api", apiCrumbText(method, url, 0, null) ?? "");
			}
			throw error;
		}
	};
	window.fetch = Object.assign(watched, window.fetch) as typeof window.fetch;
}

function onClick(event: MouseEvent) {
	const target = event.target instanceof Element ? event.target : null;
	const control = target?.closest<HTMLElement>(
		"button, a, [role='button'], [role='tab'], [role='menuitem'], summary"
	);
	if (!control) {
		return;
	}
	const text = clickCrumbText({
		ariaLabel: control.getAttribute("aria-label"),
		tag: control.tagName.toLowerCase(),
		testId: control.getAttribute("data-testid"),
		text: control.innerText ?? "",
	});
	if (text) {
		addCrumb(sessionStore(), "click", text);
	}
}

function onError(event: ErrorEvent) {
	reportClientError(event.error ?? new Error(event.message), "error");
}

function onRejection(event: PromiseRejectionEvent) {
	reportClientError(event.reason, "unhandled");
}

export function TraceCatcher() {
	const pathname = usePathname();

	useEffect(() => {
		if (installed) {
			return;
		}
		installed = true;
		const origin = apiOrigin();
		if (origin) {
			watchApiCalls(origin);
		}
		document.addEventListener("click", onClick, { capture: true });
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
	}, []);

	useEffect(() => {
		addCrumb(sessionStore(), "nav", pathname);
	}, [pathname]);

	return null;
}
