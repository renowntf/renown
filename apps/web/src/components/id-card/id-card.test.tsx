import { beforeAll, describe, expect, test } from "bun:test";
import type { MemberCard } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type { IdCard as IdCardType } from "./id-card";
import type {
	idCardLink as idCardLinkType,
	idCardPost as idCardPostType,
} from "./id-card-dialog";

let IdCard: typeof IdCardType;
let idCardLink: typeof idCardLinkType;
let idCardPost: typeof idCardPostType;
let ogCardName: (name: string) => string;
let ogMemberCard: (card: MemberCard) => Promise<Response>;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ IdCard } = await import("./id-card"));
	({ idCardLink, idCardPost } = await import("./id-card-dialog"));
	({ ogCardName, ogMemberCard } = await import("@/lib/og-member-card"));
});

const CARD: MemberCard = {
	firstSignInAt: "2026-09-14T10:00:00.000Z",
	name: "Mann & Co",
	number: 7,
	role: "Wave Breaker",
	steamId: "76561198000000001",
	total: 1234,
};

describe("the Renown ID card", () => {
	test("shows the number, the name and the title", () => {
		const markup = renderToStaticMarkup(<IdCard card={CARD} />);
		expect(markup).toContain(">#007</p>");
		expect(markup).toContain("Mann &amp; Co");
		expect(markup).toContain("Wave Breaker");
	});

	test("is gold, then silver, then steel", () => {
		const finish = (number: number) =>
			renderToStaticMarkup(<IdCard card={{ ...CARD, number }} />).match(
				/data-finish="(\w+)"/
			)?.[1];
		expect([1, 100, 101, 1000, 1001].map(finish)).toEqual([
			"gold",
			"gold",
			"silver",
			"silver",
			"steel",
		]);
	});

	test("shares the profile's address", () => {
		const link = idCardLink(CARD);
		expect(link).toEndWith("/records/player/76561198000000001");
		const post = new URL(idCardPost(CARD));
		expect(post.origin).toBe("https://x.com");
		expect(post.searchParams.get("url")).toBe(link);
		expect(post.searchParams.get("text")).toBe(
			"Mann & Co is player #007 on Renown"
		);
	});
});

describe("the share picture", () => {
	test("cuts a name that is too long for the label", () => {
		expect(ogCardName("Short")).toBe("Short");
		expect([...ogCardName("x".repeat(40))].length).toBeLessThanOrEqual(24);
	});

	test("draws every finish as a PNG", async () => {
		for (const number of [7, 512, 123_456]) {
			const answer = await ogMemberCard({ ...CARD, number });
			const bytes = new Uint8Array(await answer.arrayBuffer());
			expect(String.fromCharCode(...bytes.slice(1, 4))).toBe("PNG");
		}
	}, 30_000);
});
