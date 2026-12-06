"use server";

import { docsRoute, siteUrl } from "@/lib/shared";

import type { FeedbackResult } from "./common";
import { getFeedbackConfig } from "./config";
import { type FeedbackInput, feedbackInput } from "./schema";

// A small per-process budget so a script cannot flood the issue tracker.
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 30;
let windowStart = 0;
let windowCount = 0;
/** A line break in the quoted block, Windows or Unix. */
const LINE_BREAK = /\r?\n/;

function reserveSubmission(now = Date.now()) {
	if (now - windowStart > WINDOW_MS) {
		windowStart = now;
		windowCount = 0;
	}
	if (windowCount >= MAX_PER_WINDOW) {
		return false;
	}
	windowCount += 1;
	return true;
}

function isDocsPageUrl(url: URL) {
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		return false;
	}
	if (url.pathname !== docsRoute && !url.pathname.startsWith(`${docsRoute}/`)) {
		return false;
	}
	if (url.origin === new URL(siteUrl).origin) {
		return true;
	}
	return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function issueBody(feedback: FeedbackInput, url: URL) {
	const lines = [
		"## Docs feedback",
		"",
		`- Page: ${url.origin}${url.pathname}`,
	];
	if (feedback.opinion) {
		lines.push(
			`- Opinion: ${feedback.opinion === "good" ? "Helpful" : "Needs work"}`
		);
	}
	if (feedback.block) {
		lines.push(
			`- Block: ${url.origin}${url.pathname}#${feedback.block.id}`,
			"",
			...feedback.block.text.split(LINE_BREAK).map((line) => `> ${line}`)
		);
	}
	lines.push("", feedback.message, "", "Sent from the docs site.");
	return lines.join("\n");
}

export async function submitDocsFeedback(
	input: FeedbackInput
): Promise<FeedbackResult> {
	const parsed = feedbackInput.safeParse(input);
	if (!parsed.success) {
		return { ok: false, reason: "invalid" };
	}
	const config = getFeedbackConfig();
	if (!config) {
		return { ok: false, reason: "disabled" };
	}
	const feedback = parsed.data;
	const url = new URL(feedback.url);
	if (!isDocsPageUrl(url)) {
		return { ok: false, reason: "invalid" };
	}
	if (!reserveSubmission()) {
		return { ok: false, reason: "busy" };
	}

	const kind = feedback.block ? "Block" : "Page";
	try {
		const response = await fetch(
			`https://api.github.com/repos/${config.repo}/issues`,
			{
				body: JSON.stringify({
					body: issueBody(feedback, url),
					title: `[Docs] ${kind} feedback: ${url.pathname}`,
				}),
				headers: {
					Accept: "application/vnd.github+json",
					Authorization: `Bearer ${config.token}`,
					"Content-Type": "application/json",
					"X-GitHub-Api-Version": "2022-11-28",
				},
				method: "POST",
				signal: AbortSignal.timeout(10_000),
			}
		);
		return response.ok ? { ok: true } : { ok: false, reason: "failed" };
	} catch {
		return { ok: false, reason: "failed" };
	}
}
