import {
	assert,
	type Choice,
	choice,
	expect,
	host,
	test,
} from "@anomaly/tear/mbt";
import {
	COMMUNITY_STAT_KEYS,
	CONTRACT_ROTATION_STAT_KEYS,
} from "@renown/game-data";

import { db, freshDatabase, sync } from "./boot";

// The game server to API sync protocol (POST /api/renown/server-sync). The
// host stands in for the plugin (renown/sync.inc): each sync is a full
// snapshot of the merc's stats on that server with a sequence that must keep
// rising, a request that timed out is sent again while the first may still be
// running, an old one can arrive late, and the merc can leave and join again.
// Two game servers report the same merc. Every bit of growth must count
// exactly once, every payout must be handed out once, and a new snapshot must
// never be refused as stale.

const MERC = "76561198000000042";
const SERVERS = ["teufort-01", "expeditions-01"] as const;
type Server = (typeof SERVERS)[number];
/** The stat the totals checks read; every reported stat moves with it. */
const TOTAL_KEY = COMMUNITY_STAT_KEYS[0] ?? "kills";
const STAT_KEYS = [
	...new Set<string>([...COMMUNITY_STAT_KEYS, ...CONTRACT_ROTATION_STAT_KEYS]),
];
/** The plugin before the fix: the sequence starts again at 1 on every join. */
const RESTARTING_SEQUENCE = "sequence-restarts-on-join";

type Act =
	/** A new snapshot: the stats grew by `grow`. */
	| { op: "sync"; server: Server; grow: number }
	/** The last snapshot again, as after a timeout. */
	| { op: "retry"; server: Server }
	/** The snapshot before the last, arriving late. */
	| { op: "late"; server: Server }
	/** The merc leaves this server and joins it again. */
	| { op: "rejoin"; server: Server };
interface Reply {
	op: Act["op"];
	/** The payouts the answer tells the plugin to pay, kind:id. */
	paid: string[];
	/** Which snapshot this was, counted in send order on its server. */
	sent: number;
	sequence: number;
	server: Server;
	status: number;
	/** A later snapshot was sent on this server by the time the answer came. */
	superseded: boolean;
}
interface Snap {
	/** The community's career total of TOTAL_KEY. */
	community: number;
	/** Contract payouts stored more than once, contract:period. */
	doublePayouts: string[];
	/** TOTAL_KEY summed over each server's last kept snapshot. */
	kept: number;
	/** The merc's career total of TOTAL_KEY. */
	total: number;
}
interface Snapshot {
	level: number;
	sequence: number;
	syncedAt: string;
}
/** What the plugin keeps per merc and server. */
interface PluginSide {
	/** g_Stats: the merc's stats on this server (cumulative, in its database). */
	level: number;
	sent: Snapshot[];
	/** g_SyncSequence: the last sequence sent this session. */
	sequence: number;
}
interface Plugin {
	/** The game server's clock, in seconds; moves on with every action. */
	clock: number;
	restartingSequence: boolean;
	servers: Record<Server, PluginSide>;
}
interface State {
	/** Answers with status 202, by server#snapshot (send order: after a
	 * rejoin the old plugin reuses sequences). */
	accepted: string[];
	/** Every payout handed to the plugin, kind:id. */
	announced: string[];
	/** New snapshots turned away with nothing newer sent, server#snapshot. */
	refused: string[];
	sent: Record<Server, number>;
}

const XP = {
	career: 26_250,
	careerGrade: "Freelance",
	careerLevel: 32,
	careerRank: 32,
	careerTier: 1,
	careerXpForLevel: 26_250,
	careerXpToNext: 27_500,
	season: 12_750,
	seasonGrade: "Civilian",
	seasonLevel: 18,
	seasonPassLevel: 18,
	seasonTier: 1,
	seasonXpForLevel: 12_750,
	seasonXpToNext: 13_500,
	spellShards: 96,
	teamSupport: 2840,
	weeklyBoostBank: 100_000,
	weeklyBoostConsumed: 0,
	weeklyBoostUnlocked: false,
	weeklyDailyStreak: 0,
	weeklyDailyStreakGoal: 3,
};

/**
 * The plugin's next sync sequence (renown/sync.inc NextRenownSyncSequence):
 * one more than the last, and never behind the clock, so the first sync after
 * a join is still above every sync of an earlier session.
 */
function nextSequence(plugin: Plugin, side: PluginSide): number {
	if (plugin.restartingSequence) {
		return side.sequence + 1;
	}
	return Math.max(side.sequence + 1, plugin.clock);
}

function payload(server: Server, snapshot: Snapshot) {
	return {
		contracts: [],
		map: "mvm_decoy",
		mode: server === "expeditions-01" ? "expedition" : "rift",
		sequence: snapshot.sequence,
		serverId: server,
		stats: Object.fromEntries(STAT_KEYS.map((key) => [key, snapshot.level])),
		steamId: MERC,
		syncedAt: snapshot.syncedAt,
		xp: XP,
	};
}

function readNumber(value: unknown, path: string[]): number {
	let at: unknown = value;
	for (const part of path) {
		if (typeof at !== "object" || at === null) {
			return 0;
		}
		at = (at as Record<string, unknown>)[part];
	}
	return typeof at === "number" ? at : 0;
}

function freshSide(): PluginSide {
	return { level: 0, sent: [], sequence: 0 };
}

const api = host<Plugin, Act, Reply | null, Snap>({
	act: async (plugin, a) => {
		plugin.clock += 30;
		const side = plugin.servers[a.server];
		if (a.op === "rejoin") {
			// ResetClientState: the session's counter starts again; the stats
			// load back from the server's database.
			side.sequence = 0;
			plugin.clock += 600;
			return null;
		}
		let snapshot: Snapshot | undefined;
		if (a.op === "sync") {
			side.sequence = nextSequence(plugin, side);
			side.level += a.grow;
			snapshot = {
				level: side.level,
				sequence: side.sequence,
				// Real time: the API refuses a sync far off its own clock.
				syncedAt: new Date().toISOString(),
			};
			side.sent.push(snapshot);
		} else {
			snapshot = side.sent.at(a.op === "retry" ? -1 : -2);
		}
		if (!snapshot) {
			return null;
		}
		const { data, status } = await sync(payload(a.server, snapshot));
		const contractXp = Array.isArray(data.contractXp) ? data.contractXp : [];
		return {
			op: a.op,
			paid: contractXp.map((entry) => {
				const row = entry as { id?: string; kind?: string };
				return `${row.kind ?? "contract"}:${row.id ?? "?"}`;
			}),
			sent: side.sent.indexOf(snapshot) + 1,
			sequence: snapshot.sequence,
			server: a.server,
			status,
			// By send order, not sequence: after a rejoin an older session
			// may have sent higher sequences, which carry less.
			superseded: side.sent.indexOf(snapshot) < side.sent.length - 1,
		};
	},
	observe: async () => {
		const totals = await db
			.collection("renown_stat_totals")
			.findOne({ _id: MERC as never });
		const community = await db
			.collection("renown_stat_community")
			.findOne({ _id: "all" as never });
		const progress = await db
			.collection("renown_server_progress")
			.find({ steamId: MERC })
			.toArray();
		const payouts = await db
			.collection("renown_contract_payouts")
			.find({ steamId: MERC })
			.toArray();
		const seen = new Map<string, number>();
		for (const row of payouts) {
			const key = `${String(row.contractId)}:${String(row.period ?? row.periodKey ?? "")}`;
			seen.set(key, (seen.get(key) ?? 0) + 1);
		}
		return {
			community: readNumber(community, ["career", TOTAL_KEY]),
			doublePayouts: [...seen].filter(([, n]) => n > 1).map(([key]) => key),
			kept: progress.reduce(
				(sum, row) => sum + readNumber(row, ["stats", TOTAL_KEY]),
				0
			),
			total: readNumber(totals, ["career", TOTAL_KEY]),
		};
	},
	open: async (ctx) => {
		await freshDatabase();
		return {
			// Game server time in seconds, as GetTime() answers it.
			clock: 1_800_000_000,
			restartingSequence: ctx.bug === RESTARTING_SEQUENCE,
			servers: { "expeditions-01": freshSide(), "teufort-01": freshSide() },
		};
	},
});

export default test<Act, State, { api: typeof api }>({
	act(w, a) {
		if (a.op === "sync") {
			w.state.sent[a.server] += 1;
		}
		w.hosts.api.send(a);
	},
	bug: RESTARTING_SEQUENCE,
	check(w) {
		for (const key of w.state.refused) {
			assert(
				w.state.accepted.includes(key),
				"new-snapshot-kept",
				`new snapshot ${key} was turned away with nothing newer sent`
			);
		}
		const snap = w.snapshots.api;
		expect(snap.doublePayouts, "payout-stored-once").toEqual([]);
		// Totals may trail the snapshots until the next sync, never pass them.
		assert(
			snap.total <= snap.kept,
			"stat-totals-never-overcount",
			`totals count ${snap.total}, the kept snapshots add up to ${snap.kept}`
		);
		expect(snap.community, "community-totals-match").toEqual(snap.total);
	},
	choices(w): Choice<Act>[] {
		const out: Choice<Act>[] = [];
		for (const server of SERVERS) {
			// A little growth, a daily order's worth, or a lot.
			for (const grow of [1, 25, 400]) {
				out.push(choice<Act>({ grow, op: "sync", server }));
			}
			const sent = w.state.sent[server];
			if (sent >= 1) {
				out.push(choice<Act>({ op: "retry", server }, 2));
				out.push(choice<Act>({ op: "rejoin", server }));
			}
			if (sent >= 2) {
				out.push(choice<Act>({ op: "late", server }));
			}
		}
		return out;
	},
	concurrency: 3,
	hosts: { api },
	id: "server-sync",
	maxSteps: 10,
	reply(w, _sent, answer) {
		// The host answers with a Reply, or null for a step with no request.
		const reply = answer as Reply | null;
		if (!reply) {
			return;
		}
		const key = `${reply.server}#${reply.sent} (sequence ${reply.sequence})`;
		assert(
			[202, 409].includes(reply.status),
			"sync-status",
			`${reply.op} ${key} answered ${reply.status}`
		);
		if (reply.status === 202) {
			assert(
				!w.state.accepted.includes(key),
				"sync-accepted-once",
				`${key} was accepted twice`
			);
			w.state.accepted.push(key);
		}
		// A new snapshot may be turned away only for a newer one, which
		// carries everything it had, or when a retry of it was kept instead:
		// the check after the step sees every answer of the step.
		if (reply.op === "sync" && reply.status !== 202 && !reply.superseded) {
			w.state.refused.push(key);
		}
		for (const paid of reply.paid) {
			assert(
				!w.state.announced.includes(paid),
				"payout-announced-once",
				`${paid} was handed to the plugin to pay twice`
			);
			w.state.announced.push(paid);
		}
	},
	state: () => ({
		accepted: [],
		announced: [],
		refused: [],
		sent: { "expeditions-01": 0, "teufort-01": 0 },
	}),
});
