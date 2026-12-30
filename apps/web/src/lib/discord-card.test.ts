import { describe, expect, test } from "bun:test";

import { cardApiPath, parseCard } from "./discord-card";

// The Discord card route's address and the API answer it draws.

describe("discord cards", () => {
	test("only the card's own keys reach the API", () => {
		expect(
			cardApiPath(
				new URLSearchParams(
					"kind=rank&steam=76561198000007001&v=123&token=x&board=season"
				)
			)
		).toBe(
			"/api/discord/card?kind=rank&steam=76561198000007001&board=season&v=123"
		);
		expect(cardApiPath(new URLSearchParams("steam=1"))).toBeNull();
	});

	test("a card is checked before it is drawn", () => {
		const card = {
			kicker: "Leaderboard | SG",
			portrait: "/assets/tf2/class-soldier.png",
			rows: [{ country: "SG", name: "Example Ada", place: 1, value: "Lv 90" }],
			title: "Career level",
		};
		expect(parseCard(card)).toEqual(card);
		expect(
			parseCard({ ...card, portrait: "https://example.com/a.png" })
		).toBeNull();
		expect(
			parseCard({ ...card, portrait: "/assets/../secret.png" })
		).toBeNull();
		expect(parseCard({ kicker: "x" })).toBeNull();
		expect(parseCard(null)).toBeNull();
	});
});
