import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type * as ChatModule from "./admin-chat";
import type * as QueueModule from "./review-queue";

// A staff list that is read again and gets no answer: the old list stays, and
// a line over it says so. Each test renders the real page over a made-up read.

const FAILED = "Could not load this. Try again.";
const nothing = () => undefined;
const read = { failed: false };

let chat: typeof ChatModule;
let queue: typeof QueueModule;
let restore: () => void = nothing;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	const realRead = { ...(await import("./use-admin-read")) };
	const realMod = { ...(await import("./use-chat-mod")) };
	restore = () => {
		mock.module("./use-admin-read", () => realRead);
		mock.module("./use-chat-mod", () => realMod);
	};
	mock.module("./use-admin-read", () => ({
		useAdminRead: () => ({
			data: { items: [], more: false, waiting: 0 },
			failed: read.failed,
			reload: nothing,
		}),
	}));
	mock.module("./use-chat-mod", () => ({
		useChatMod: () => ({
			failed: read.failed,
			message: "",
			reload: nothing,
			run: nothing,
			take: nothing,
			view: { log: [], mutes: [], reports: [] },
		}),
	}));
	chat = await import("./admin-chat");
	queue = await import("./review-queue");
});

afterAll(() => restore());

function pages(): { html: string; old: string }[] {
	const { AdminMuted, AdminReports } = chat;
	const { ReviewList } = queue;
	return [
		{ html: renderToStaticMarkup(<AdminReports />), old: "No report waits." },
		{ html: renderToStaticMarkup(<AdminMuted />), old: "Nobody is muted." },
		{
			html: renderToStaticMarkup(
				<ReviewList
					acceptNote=""
					closed=""
					onShow={nothing}
					parse={() => null}
					path="/example"
					show="waiting"
					tag={() => ""}
					title="Example queue"
				>
					{() => null}
				</ReviewList>
			),
			old: "Nothing waits.",
		},
	];
}

describe("A staff list that could not be read again", () => {
	test("keeps the old list and says so, with a way to try again", () => {
		read.failed = true;
		for (const { html, old } of pages()) {
			expect(html).toContain(FAILED);
			expect(html).toContain("Retry");
			expect(html).toContain(old);
		}
	});

	test("says nothing after a read that worked", () => {
		read.failed = false;
		for (const { html, old } of pages()) {
			expect(html).not.toContain(FAILED);
			expect(html).toContain(old);
		}
	});
});
