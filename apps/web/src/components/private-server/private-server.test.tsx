import { describe, expect, test } from "bun:test";
import type {
	PrivateServerAnswer,
	PrivateServerView,
} from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import { PrivateServerBody } from "./private-server-view";
import { askAgainMs, goneWords, serverWords } from "./private-server-words";

// What /private shows. Example data only: the mercs and the server are made
// up.

const HOST = {
	image: null,
	name: "Example Saxton",
	steamId: "76561198000000001",
};
const FRIEND = { image: null, name: null, steamId: "76561198000000002" };
const SERVER: PrivateServerView = {
	allow: [HOST, FRIEND],
	closing: false,
	connectAddress: "example.test:27015",
	label: "Example Missions",
	maxPlayers: 6,
	players: 2,
	ready: true,
};
const NOTHING: PrivateServerAnswer = { invited: [], pass: null, server: null };
const PASS = { until: "2027-01-31T12:00:00.000Z" };
const WAITING = { ...SERVER, connectAddress: null, ready: false };

const nothing = () => undefined;

function render(answer: PrivateServerAnswer): string {
	return renderToStaticMarkup(
		<PrivateServerBody
			actions={{
				busy: false,
				onAdd: nothing,
				onClose: nothing,
				onCopy: nothing,
				onOpen: nothing,
				onRemove: nothing,
			}}
			answer={answer}
			zone="UTC"
		/>
	);
}

describe("the private server page", () => {
	test("without a Pass there is no button, and nothing about buying one", () => {
		const html = render(NOTHING);
		expect(html).toContain("Nobody has let you on a private server yet");
		expect(html).not.toContain("<button");
		expect(html).not.toMatch(/pass|buy|\$|sale/i);
	});

	test("a Pass holder may open one", () => {
		const html = render({ ...NOTHING, pass: PASS });
		expect(html).toContain('data-testid="private-open"');
		expect(html).not.toContain('data-testid="private-own"');
	});

	test("the host joins, edits the list and closes it, but stays on it", () => {
		const html = render({ ...NOTHING, pass: PASS, server: SERVER });
		expect(html).toContain('href="steam://connect/example.test:27015"');
		expect(html).toContain("2 of 6");
		expect(html).toContain(`aria-label="Remove ${FRIEND.steamId}"`);
		expect(html).not.toContain(`aria-label="Remove ${HOST.name}"`);
		expect(html).toContain('data-testid="private-close"');
		expect(html).not.toContain('data-testid="private-open"');
	});

	test("a closing server takes no more changes", () => {
		const html = render({ ...NOTHING, server: { ...SERVER, closing: true } });
		expect(html).toContain("when the run in progress is over");
		expect(html).not.toContain("<button");
	});

	test("there is no way in before the server is ready", () => {
		const html = render({
			invited: [
				{ connectAddress: null, host: HOST, label: "Example", ready: false },
			],
			pass: PASS,
			server: WAITING,
		});
		expect(html).not.toContain("steam://");
		expect(html).toContain("Getting ready");
	});

	test("a merc on the list sees whose server it is, and joins", () => {
		const html = render({
			...NOTHING,
			invited: [
				{
					connectAddress: "example.test:27015",
					host: HOST,
					label: "Example Missions",
					ready: true,
				},
			],
		});
		expect(html).toContain('data-testid="private-join"');
		expect(html).toContain(HOST.name);
		expect(html).not.toContain('data-testid="private-none"');
	});
});

describe("its words", () => {
	test("say where the server stands", () => {
		expect(serverWords(WAITING)).toContain("Getting it ready");
		expect(serverWords(SERVER)).toContain("for 15 minutes");
	});

	test("say why a server is gone, and nothing while it is there", () => {
		const after = { ...NOTHING, pass: PASS };
		expect(goneWords(null, after)).toBeNull();
		expect(goneWords(SERVER, { ...after, server: SERVER })).toBeNull();
		expect(goneWords(WAITING, after)).toContain("Someone else got onto");
		expect(goneWords(WAITING, after, true)).toContain("is closed");
		expect(goneWords(SERVER, after)).toContain("went back");
	});

	test("the page asks sooner while a server gets ready", () => {
		expect(askAgainMs({ ...NOTHING, server: WAITING })).toBeLessThan(
			askAgainMs(NOTHING)
		);
	});
});
