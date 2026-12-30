import { beforeAll, describe, expect, test } from "bun:test";
import type { ProfileStatSource } from "@renown/game-data";
import { renderToStaticMarkup } from "react-dom/server";

import type {
	ChosenStats as ChosenStatsType,
	EditStats as EditStatsType,
} from "./stat-picker";
import type { StatTiles as StatTilesType } from "./stat-tiles";
import type { picksFrom as picksFromType } from "./use-profile-stats";

let ChosenStats: typeof ChosenStatsType;
let EditStats: typeof EditStatsType;
let picksFrom: typeof picksFromType;
let StatTiles: typeof StatTilesType;

beforeAll(async () => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ ChosenStats, EditStats } = await import("./stat-picker"));
	({ StatTiles } = await import("./stat-tiles"));
	({ picksFrom } = await import("./use-profile-stats"));
});

const SOURCE: ProfileStatSource = {
	career: { healing: 900, missionsCompleted: 12, robotsKilled: 345 },
	records: null,
};
const NO_MOVE = () => undefined;

function labels(picks: string[], source = SOURCE): string[] {
	const markup = renderToStaticMarkup(
		<StatTiles label="Stats" picks={picks} source={source} />
	);
	return [...markup.matchAll(/<small>([^<]*)<\/small>/g)].map(
		(match) => match[1] ?? ""
	);
}

describe("the stat tiles of a profile hero", () => {
	test("stand in the order the player picked", () => {
		expect(labels(["robotsKilled", "healing"])).toEqual(["Robots", "Healing"]);
		expect(labels(["healing", "robotsKilled"])).toEqual(["Healing", "Robots"]);
	});

	test("show the usual stats when nothing is picked, without empty ones", () => {
		expect(labels([])).toEqual(["Missions won", "Robots"]);
	});

	test("are not there at all when there is no stat to show", () => {
		expect(
			renderToStaticMarkup(
				<StatTiles
					label="Stats"
					picks={[]}
					source={{ career: {}, records: null }}
				/>
			)
		).toBe("");
	});
});

describe("the chosen stats in the picker", () => {
	test("have an arrow each way, off at the ends", () => {
		const markup = renderToStaticMarkup(
			<ChosenStats keys={["healing", "robotsKilled"]} onMove={NO_MOVE} />
		);
		const off = [...markup.matchAll(/<button[^>]*>/g)]
			.map((match) => match[0])
			.filter((button) => button.includes("disabled"));
		expect(markup.match(/<button/g)).toHaveLength(4);
		expect(off).toHaveLength(2);
		expect(off[0]).toContain("Move Healing given left");
		expect(off[1]).toContain("right");
	});

	test("say what shows when nothing is picked", () => {
		expect(
			renderToStaticMarkup(<ChosenStats keys={[]} onMove={NO_MOVE} />)
		).toContain("Your profile shows the usual stats.");
	});
});

describe("the button under your own stats", () => {
	const steamId = "76561198000000001";
	const under = (answer: unknown) => {
		const { failed, keys } = picksFrom(answer, steamId);
		return renderToStaticMarkup(
			<EditStats
				source={SOURCE}
				stats={{
					done: true,
					failed,
					picks: keys,
					retry: NO_MOVE,
					save: () => Promise.resolve(false),
				}}
			/>
		);
	};

	test("opens the picker once your picks are read, also with none", () => {
		expect(under({ statDisplays: ["healing"] })).toContain("Edit stats");
		expect(under({ statDisplays: [] })).toContain("Edit stats");
	});

	test("is Try again when they could not be read", () => {
		for (const answer of [null, { error: "Down" }]) {
			const markup = under(answer);
			expect(markup).toContain("Your picked stats did not load.");
			expect(markup).toContain("Try again");
			expect(markup).not.toContain("Edit stats");
		}
	});
});
