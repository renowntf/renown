import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import type {
	PartyQueue,
	PartyStatus,
	PlaylistState,
	QueueTicket,
} from "@renown/game-data";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type * as OrderDockModule from "../lobby/order-dock";
import type { OrderDock as Dock } from "../lobby/use-order-dock";
import { ServerNow } from "../playlist-data";
import type * as QueueStatusBarModule from "../shell/queue-status-bar";
import { askSiteTime } from "../site-clock";
import type { PartyState } from "../use-party";
import type { QueueHandle } from "../use-queue";
import { LobbyQueueContext } from "./lobby-queue-context";
import type * as PlayActionModule from "./play-action";
import type * as QueueActionModule from "./queue-action";

// The queue on a device whose clock is minutes off: the wait, the held slots,
// the way back to a team and the cooldown show the API's time everywhere.
// Example data only: made-up mercs and times.

const TAGS = /<[^>]*>/g;

const API = Date.parse("2026-12-15T08:00:00.000Z");
const MINUTE = 60_000;
const FAST = 12 * MINUTE;
/** The page's clock on that device. */
const DEVICE = API + FAST;

let OrderDock: typeof OrderDockModule.OrderDock;
let PlayAction: typeof PlayActionModule.PlayAction;
let QueueAction: typeof QueueActionModule.QueueAction;
let QueueStatusBar: typeof QueueStatusBarModule.QueueStatusBar;

beforeAll(async () => {
	// The web env needs an API address to load.
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:8787";
	({ OrderDock } = await import("../lobby/order-dock"));
	({ PlayAction } = await import("./play-action"));
	({ QueueAction } = await import("./queue-action"));
	({ QueueStatusBar } = await import("../shell/queue-status-bar"));
});

afterEach(() => {
	askSiteTime()(new Date().toISOString());
});

/** An answer of the API came: the device is FAST ahead of it. */
function fastDevice() {
	askSiteTime()(new Date(Date.now() - FAST).toISOString());
}

/** A time of the API. Half a second over, so a slow run reads the same. */
function at(ms: number): string {
	return new Date(API + ms + 500).toISOString();
}

const MATCH = {
	connectAddress: "203.0.113.5:27015",
	entryId: null,
	expiresAt: at(45_000),
	label: "Example Missions",
	serverId: "teufort-01",
};

const READY: PartyQueue = {
	entryIds: [],
	etaSeconds: null,
	joinedAt: at(-85_000),
	match: MATCH,
	position: 0,
	stage: "ready",
};

const STARTING: PartyQueue = {
	...READY,
	etaSeconds: 120,
	match: null,
	stage: "starting",
};

function statusOf(fields: Partial<PartyStatus>): PartyStatus {
	const steamId = "76561198000000001";
	return {
		generatedAt: at(-30_000),
		invites: [],
		lobby: { generatedAt: at(0), playlists: [] },
		me: { cleared: [], displayName: "Example Merc 1", image: null, steamId },
		open: true,
		party: {
			code: "ABCDEFGH",
			id: "example-party",
			members: [
				{
					arrivedAt: null,
					away: false,
					cleared: [],
					displayName: "Example Merc 1",
					image: null,
					leader: true,
					queued: true,
					ready: true,
					steamId,
					you: true,
				},
			],
			pending: [],
			selection: { entryIds: [], pick: "chosen" },
		},
		queue: null,
		...fields,
	};
}

function partyOf(fields: Partial<PartyStatus>): PartyState {
	return {
		busy: () => false,
		selection: { entryIds: [], pick: "chosen" },
		status: statusOf(fields),
	} as unknown as PartyState;
}

/** What is written on the screen, the tags taken out. */
function words(node: ReactNode): string {
	return renderToStaticMarkup(node).replaceAll(TAGS, "");
}

function block(fields: Partial<PartyStatus>): string {
	return words(
		<QueueAction now={DEVICE} party={partyOf(fields)} playlists={[]} />
	);
}

describe("the Play block with a device clock that runs fast", () => {
	test("counts the held slots and the wait by the API", () => {
		fastDevice();
		expect(block({ queue: READY })).toContain("Slots held for 0:45");
		const starting = block({ queue: STARTING });
		expect(starting).toContain("1:24");
		expect(starting).toContain("Up in about 1:30");
	});

	test("Rejoin stays while the seat is held", () => {
		fastDevice();
		const html = block({
			rejoin: {
				connectAddress: "203.0.113.5:27015",
				entryId: null,
				expiresAt: at(3 * MINUTE),
				label: "Example Missions",
				mapId: "mvm_example",
				playlistId: "missions",
				serverId: "teufort-01",
			},
		});
		expect(html).toContain("Your slot is held for 3:00");
	});

	test("a queue cooldown shows until it is over", () => {
		fastDevice();
		const html = block({
			conduct: {
				cooldownUntil: at(4.5 * MINUTE),
				line: "You left 1 match in the last 24 hours.",
				nextCooldownMinutes: 15,
				offences: 1,
			},
		});
		expect(html).toContain("Queue opens again in 5 min");
		expect(html).toContain("Queue cooldown: 5 min");
	});
});

describe("the queue elsewhere with a device clock that runs fast", () => {
	test("the queue bar", () => {
		fastDevice();
		const bar = (queue: PartyQueue) =>
			words(
				<ServerNow value={DEVICE}>
					<QueueStatusBar
						live={null}
						onBack={() => undefined}
						onOpenLive={() => undefined}
						party={partyOf({ queue })}
						playlists={[]}
						queue={{ pending: false, ticket: null } as unknown as QueueHandle}
						show="all"
					/>
				</ServerNow>
			);
		expect(bar(READY)).toContain("Match ready 0:45");
		expect(bar(STARTING)).toContain("Starting a server 1:24");
	});

	test("the phone's order bar", () => {
		fastDevice();
		const dock = {
			open: false,
			setOpen: () => undefined,
			sheet: null,
		} as unknown as Dock;
		expect(
			words(
				<ServerNow value={DEVICE}>
					<OrderDock
						dock={dock}
						list="Missions"
						mission="Example Mission"
						queue={READY}
					>
						{null}
					</OrderDock>
				</ServerNow>
			)
		).toContain("Slots held0:45");
	});

	test("a slot of the lobby queue", () => {
		fastDevice();
		const ticket: QueueTicket = {
			etaSeconds: null,
			joinedAt: at(-85_000),
			match: MATCH,
			mercs: ["Example Merc 1"],
			playlistId: "missions",
			position: 1,
			stage: "ready",
		};
		const queue = { lobby: null, pending: false, steam: null, ticket };
		expect(
			words(
				<ServerNow value={DEVICE}>
					<LobbyQueueContext
						value={{
							authenticated: true,
							queue: queue as unknown as QueueHandle,
						}}
					>
						<PlayAction
							activity={[]}
							activityStatus="ready"
							connecting={null}
							onJoin={() => undefined}
							onSelectPlaylist={() => undefined}
							playlists={[]}
							selected={
								{
									playlist: { id: "missions", label: "Missions" },
								} as unknown as PlaylistState
							}
						/>
					</LobbyQueueContext>
				</ServerNow>
			)
		).toContain("Slot held for 0:46");
	});
});
