import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	communityGoalsFor,
	computeCommunityGoal,
	DEFAULT_COMMUNITY_GOALS,
	MVM_MISSIONS,
	MVM_ROBOTS,
	type PortalSnapshot,
	ROBOT_HEAD_STILLS_URL,
	ROTATION_BOSS_ROBOT_IDS,
	robotHeadBadge,
	robotHeadStill,
} from "@renown/game-data";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type * as GoalCardModule from "./community/community-goal-card";
import type * as ArtModule from "./portal/collector-book-art";
import type * as BookModule from "./portal/collector-book-enemies";
import type * as RobotsModule from "./portal/contracts-view-robots";
import type * as PinModule from "./portal/live-radar-pin";
import type * as MapModule from "./portal/records-map-robots";
import type * as DossierModule from "./portal/robot-dossier";
import type * as GhostModule from "./season-0/ghost-town";

// Every robot head the site draws wears its robot's own wave bar icon as a
// badge at its bottom right (robot-head.tsx), so a Demoknight and a Demoman
// are told apart: on Contracts' wave bars and bounties, in robot files, the
// Collector's Book, map profiles, community bosses, the live radar and the
// season page. Each badge is a TF2 picture the site has (tools/tf-assets),
// and each head has its robot's name for a screen reader and on hover. The
// Tank, whose picture is the whole Tank, has none.

const MANIFEST = readFileSync(
	join(import.meta.dir, "../../../../tools/tf-assets/manifest.txt"),
	"utf8"
);
const HEAD =
	/<span aria-label="([^"]*)" class="rhd[^"]*" data-kind="([a-z]+)" role="img" style="--rhd-size:\d+px" title="([^"]*)">(<img[^>]*>)(<img[^>]*>)?/g;
const SRC = /src="([^"]+)"/;

interface Head {
	badge: string | null;
	kind: string;
	name: string;
	src: string;
	title: string;
}

function headsIn(element: ReactElement): Head[] {
	const html = renderToStaticMarkup(element);
	const heads = [...html.matchAll(HEAD)].map((match) => ({
		badge: match[5]?.includes('class="rhd__badge"')
			? (SRC.exec(match[5])?.[1] ?? "")
			: null,
		kind: match[2] ?? "",
		name: match[1] ?? "",
		src: SRC.exec(match[4] ?? "")?.[1] ?? "",
		title: match[3] ?? "",
	}));
	// Nothing draws a head but through RobotHead.
	expect(heads).toHaveLength(
		html.split('class="rhd ').length - 1 + html.split('class="rhd"').length - 1
	);
	return heads;
}

const onDisk = (url: string) => MANIFEST.includes(`  apps/web/public${url}\n`);

/** Every head: named, and badged with a picture there is. Not the Tank,
 * whose picture is the whole Tank, nor a robot drawn by its wave icon
 * already (a community boss from outside the robot files). */
function expectBadged(heads: readonly Head[]) {
	expect(heads.length).toBeGreaterThan(0);
	const wrong = heads.filter((head) =>
		head.kind === "tank" || !head.src.startsWith(ROBOT_HEAD_STILLS_URL)
			? head.badge !== null || !head.name
			: !(head.badge && onDisk(head.badge) && head.name && head.title)
	);
	expect(wrong).toEqual([]);
}

let GoalCard: typeof GoalCardModule.GoalCard;
let ItemArt: typeof ArtModule.ItemArt;
let robotsChapter: typeof BookModule.robotsChapter;
let MissionRobots: typeof RobotsModule.MissionRobots;
let RobotFace: typeof PinModule.RobotFace;
let MapRobots: typeof MapModule.MapRobots;
let MapBounties: typeof MapModule.MapBounties;
let FileHead: typeof DossierModule.FileHead;
let GhostTown: typeof GhostModule.GhostTown;
let missionsOf: typeof import("./portal/records-map-data").missionsOf;
let robotsOf: typeof import("./portal/records-map-robot-lists").robotsOf;
let bountiesOf: typeof import("./portal/records-map-robot-lists").bountiesOf;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ GoalCard } = await import("./community/community-goal-card"));
	({ ItemArt } = await import("./portal/collector-book-art"));
	({ robotsChapter } = await import("./portal/collector-book-enemies"));
	({ MissionRobots } = await import("./portal/contracts-view-robots"));
	({ RobotFace } = await import("./portal/live-radar-pin"));
	({ MapBounties, MapRobots } = await import("./portal/records-map-robots"));
	({ FileHead } = await import("./portal/robot-dossier"));
	({ GhostTown } = await import("./season-0/ghost-town"));
	({ missionsOf } = await import("./portal/records-map-data"));
	({ bountiesOf, robotsOf } = await import(
		"./portal/records-map-robot-lists"
	));
}, 30_000);

const GUEST = {
	bountyProgress: {},
	missionContracts: [],
} as unknown as PortalSnapshot;
const openNothing = () => undefined;
const NOW = Date.parse("2026-12-09T12:00:00Z");

describe("a robot head's badge", () => {
	test("Contracts: every wave bar tile and bounty of every mission", () => {
		for (const mission of MVM_MISSIONS) {
			const element = (
				<MissionRobots
					authenticated={false}
					missionId={mission.id}
					snapshot={GUEST}
				/>
			);
			expectBadged(headsIn(element));
			// A Wanted poster's 3D stage wears the same icon at its corner.
			const html = renderToStaticMarkup(element);
			const posters = html.split('class="ct-wanted"').length - 1;
			const badges = [
				...html.matchAll(/class="ct-wanted__badge"[^>]*src="([^"]+)"/g),
			].map((match) => match[1] ?? "");
			expect(badges).toHaveLength(posters);
			expect(badges.filter((url) => !onDisk(url))).toEqual([]);
		}
	});

	test("a mission's variant wears its own icon: the Giant Heavy's heater", () => {
		const mission = MVM_MISSIONS.find((each) =>
			MVM_ROBOTS.find((robot) => robot.id === "giant-heavy")?.missions.some(
				(sighting) =>
					sighting.missionId === each.id &&
					sighting.icon === "heavy_heater_giant"
			)
		);
		expect(mission).toBeDefined();
		const heads = headsIn(
			<MissionRobots
				authenticated={false}
				missionId={mission?.id ?? ""}
				snapshot={GUEST}
			/>
		);
		expect(heads.map((head) => head.badge)).toContain(
			"/assets/renown/robots/heavy_heater_giant.png"
		);
	});

	test("the Collector's Book: every robot of the chapter", () => {
		const items = robotsChapter(GUEST, false, null).sets.flatMap((set) =>
			set.items.filter((item) => item.robot)
		);
		expect(items.length).toBeGreaterThan(50);
		const heads = items.flatMap((item) => headsIn(<ItemArt item={item} />));
		expect(heads).toHaveLength(items.length);
		expectBadged(heads);
	});

	test("a robot file: every robot, on every mission it walks", () => {
		for (const robot of MVM_ROBOTS) {
			for (const missionId of [
				undefined,
				...robot.missions.map((each) => each.missionId),
			]) {
				const heads = headsIn(
					<FileHead file={{ missionId, number: 1, robot, seen: true }}>
						<h3>{robot.name}</h3>
					</FileHead>
				);
				expectBadged(heads);
				expect(heads[0]?.src).toBe(robotHeadStill(robot, missionId));
				expect(heads[0]?.badge).toBe(robotHeadBadge(robot, missionId));
			}
		}
	});

	test("a map profile: who walks there and its bounties", () => {
		for (const mapId of new Set(MVM_MISSIONS.map((each) => each.mapId))) {
			const missions = missionsOf(mapId);
			const { ranks, robots } = robotsOf(missions);
			const bounties = bountiesOf(missions);
			if (robots.length > 0) {
				expectBadged(headsIn(<MapRobots ranks={ranks} />));
			}
			if (bounties.length > 0) {
				expectBadged(
					headsIn(<MapBounties bounties={bounties} missions={missions} />)
				);
			}
		}
	});

	test("the live radar: a robot told apart by its mission", () => {
		const heads = headsIn(
			<RobotFace
				robot={{
					giant: true,
					head: "/assets/renown/robots/heads/heavy_boss.webp",
					icon: "heavy_giant",
					label: "Giant Heavy",
				}}
			/>
		);
		expectBadged(heads);
		expect(heads[0]?.badge).toBe("/assets/renown/robots/heavy_giant.png");
		expect(heads[0]?.name).toBe("Giant Heavy");
	});

	test("community bosses: on Contracts, and on Play's poster with no portrait", () => {
		const { season } = communityGoalsFor(DEFAULT_COMMUNITY_GOALS, NOW);
		for (const robotId of ROTATION_BOSS_ROBOT_IDS) {
			const definition = { ...season, boss: { ...season.boss, robotId } };
			const entry = {
				contributors: 5,
				definition,
				me: null,
				state: computeCommunityGoal(definition, [], NOW),
				top: [],
			};
			const heads = headsIn(
				<GoalCard
					feed={{ goals: [entry], load: "live" }}
					now={NOW}
					onOpen={openNothing}
					place="board"
				/>
			);
			expectBadged(heads);
			expect(heads[0]?.kind).toBe(robotId === "tank" ? "tank" : "boss");
		}
		const custom = {
			contributors: 5,
			definition: {
				...season,
				boss: { ...season.boss, robotId: "giant-heavy" },
			},
			me: null,
			state: computeCommunityGoal(season, [], NOW),
			top: [],
		};
		const poster = headsIn(
			<GoalCard
				feed={{ goals: [custom], load: "live" }}
				now={NOW}
				place="today"
			/>
		);
		expectBadged(poster);
	});

	test("the season page: Ghost Town's robots", () => {
		expectBadged(headsIn(<GhostTown />));
	});
});
