// Notifications in the mock API (see dev-mock-api.ts and game-data
// notifications.ts). EXAMPLE DATA ONLY: made-up mercs, items and offers,
// kept in memory until the mock stops.
//
//   MOCK_NOTIFICATIONS=open    (default) one notice of every kind, two live
//                              announcements, and a new notice every 20
//                              seconds after the first visit, so the cards
//                              can be watched sliding in
//   MOCK_NOTIFICATIONS=empty   nothing at first; new ones still arrive
//   MOCK_NOTIFICATIONS=closed  answer 404, as an API without notifications
//
// Admin: GET/POST /api/renown/admin/announcements and PATCH/DELETE /:id work
// on the same list, for the signed-in example merc.

import type {
	Announcement,
	AnnouncementDraft,
	NotificationKind,
	RenownNotification,
} from "../packages/game-data/src/index";
import {
	ANNOUNCEMENT_ID_PREFIX,
	ANNOUNCEMENT_LIVE_MAX,
	announcementDraftProblem,
	announcementIsLive,
	announcementNotification,
	announcementShowsOn,
	DEFAULT_SEASON,
	DEFAULT_SEASON_PARTS,
	defaultNotificationActions,
	NOTIFICATION_LIST_MAX,
	notificationKindInfo,
	sortNotifications,
} from "../packages/game-data/src/index";
import { type MockAnswer, ok, readJsonBody, refuse } from "./dev-mock/answer";
import { HOUR, MINUTE } from "./dev-mock/time";

const mode = process.env.MOCK_NOTIFICATIONS ?? "open";
const DRIP_FIRST_MS = 8000;
const DRIP_EVERY_MS = 20_000;

type Example = [
	kind: NotificationKind,
	title: string | null,
	body: string,
	link: string | null,
	data: Record<string, string>,
	icon?: string,
];

/** One of every kind, in the merc's own words. */
const EXAMPLES: readonly Example[] = [
	[
		"trade_offer",
		"You have a new trade offer",
		'Example Spy sent you a trade offer: "Two Elite Medic tokens for your Commando Heavy?"',
		"/items#trade",
		{ offerId: "mock-offer-1" },
	],
	[
		"trade_accepted",
		null,
		"Example Engie accepted your offer. The tokens are in your backpack.",
		"/items#trade",
		{ offerId: "mock-offer-2" },
	],
	[
		"trade_declined",
		null,
		"Example Scout turned down your offer.",
		"/items#trade",
		{ offerId: "mock-offer-3" },
	],
	[
		"trade_countered",
		null,
		"Example Sniper answered your offer with one of their own.",
		"/items#trade",
		{ offerId: "mock-offer-4" },
	],
	[
		"trade_invite",
		null,
		"Example Demo wants to trade live.",
		"/items#trade",
		{ inviteId: "mock-live-1" },
	],
	[
		"party_invite",
		null,
		"Example Medic invited you to their party. 2 mercs in it now.",
		"/play",
		{ inviteId: "mock-invite-1", partyId: "mock-party-1" },
	],
	[
		"party_joined",
		null,
		"Example Heavy joined your party.",
		"/play",
		{ partyId: "mock-party-2", steamId: "76561198000001001" },
	],
	[
		"party_left",
		null,
		"Example Pyro left your party.",
		"/play",
		{ partyId: "mock-party-2", steamId: "76561198000000021" },
	],
	[
		"party_removed",
		null,
		"The leader removed you from Example Soldier's party.",
		"/play",
		{ partyId: "mock-party-3" },
	],
	[
		"queue_ready",
		null,
		"Mannworks, Mann Co. Mayhem. Slots are held for your party.",
		"/play",
		{ connectAddress: "203.0.113.10:27015", matchId: "mock-match-1" },
	],
	[
		"item_received",
		"New item acquired!",
		"Santa Hat 2026. It is in your Locker.",
		"/locker",
		{},
		"/assets/renown/tf/icons/backpack/player/items/all_class/oh_xmas_tree.webp",
	],
	[
		"achievement",
		null,
		"Buster Control, silver coin. 250 Sentry Busters stopped.",
		"/records?view=achievements",
		{},
	],
	[
		"badge",
		"New badge!",
		"Years of Service: the Two Year Club.",
		"/locker",
		{},
	],
	[
		"honor",
		null,
		"You are today's Moneybags: 18,450 credits picked up yesterday.",
		"/records",
		{},
	],
	[
		"contract_complete",
		null,
		"Field Medic paid out: 400 XP and a Freelance Medic token.",
		"/contracts",
		{},
	],
	[
		"level_up",
		null,
		"Season level 19. A new Season Pass reward is waiting.",
		"/pass",
		{},
	],
	[
		"recruit_joined",
		null,
		"Example Scout enlisted with your call-up link. Thanks, recruiter.",
		null,
		{},
	],
	[
		"community_goal",
		null,
		"Operation Bar Heap reached tier 2. Everyone who helped gets the reward.",
		null,
		{},
	],
	[
		"announcement",
		"Creator application",
		"Your Creator application was accepted.",
		"/apply",
		{},
	],
];

let counter = 0;

function make(
	example: Example,
	ago: number,
	read: boolean
): RenownNotification {
	const [kind, title, body, link, data, icon] = example;
	const info = notificationKindInfo(kind);
	const createdAt = new Date(Date.now() - ago).toISOString();
	counter += 1;
	return {
		actions: defaultNotificationActions(kind),
		body,
		createdAt,
		data,
		// An invite or a ready match lapses; the examples on the list have.
		expiresAt: info.sticky
			? new Date(
					Date.now() - ago + (kind === "queue_ready" ? 45_000 : 10 * MINUTE)
				).toISOString()
			: null,
		icon: icon ?? null,
		id: `mock-note-${counter}`,
		kind,
		link,
		readAt: read ? createdAt : null,
		title: title ?? info.heading,
	};
}

let notes: RenownNotification[] =
	mode === "open"
		? EXAMPLES.map((example, index) =>
				// The first three are unread; the rest are older and read.
				make(
					example,
					index < 3 ? (index + 1) * 2 * MINUTE : (index + 1) * 47 * MINUTE,
					index >= 3
				)
			)
		: [];

/** Arrive one by one after the first visit, every kind in turn. */
const DRIP: readonly Example[] = [
	EXAMPLES[10] as Example,
	EXAMPLES[0] as Example,
	[
		"party_invite",
		null,
		"Example Engie invited you to their party. 4 mercs in it now.",
		"/play",
		{ inviteId: "mock-invite-drip", partyId: "mock-party-drip" },
	],
	...EXAMPLES.filter(
		([kind]) =>
			![
				"item_received",
				"trade_offer",
				"party_invite",
				"queue_ready",
				"trade_invite",
			].includes(kind)
	),
];
let firstVisit: number | null = null;
let dripped = 0;

function drip() {
	if (firstVisit === null) {
		firstVisit = Date.now();
		return;
	}
	const due =
		Math.floor((Date.now() - firstVisit - DRIP_FIRST_MS) / DRIP_EVERY_MS) + 1;
	while (dripped < due) {
		const example = DRIP[dripped % DRIP.length] as Example;
		const [kind, title, body, link, data, icon] = example;
		// Each arrival is its own event, so it gets its own ids.
		const fresh = Object.fromEntries(
			Object.entries(data).map(([key, value]) => [key, `${value}-${dripped}`])
		);
		notes.unshift(make([kind, title, body, link, fresh, icon], 0, false));
		dripped += 1;
	}
}

let announcements: Announcement[] =
	mode === "open"
		? [
				{
					audience: "everyone",
					body: "Smissmas 2026 is live: festive robots on every server and double ducks until 2 January.",
					createdAt: new Date(Date.now() - 3 * HOUR).toISOString(),
					createdBy: "Example Admin",
					endsAt: new Date(Date.now() + 30 * 24 * HOUR).toISOString(),
					id: "mock-ann-smissmas",
					link: "/play",
					severity: "event",
					startsAt: new Date(Date.now() - 3 * HOUR).toISOString(),
					title: "Smissmas has come to Mann Co.",
				},
				{
					audience: "site",
					body: "The servers restart for an update on Thursday at 04:00 UTC, for about 20 minutes.",
					createdAt: new Date(Date.now() - HOUR).toISOString(),
					createdBy: "Example Admin",
					endsAt: new Date(Date.now() + 3 * 24 * HOUR).toISOString(),
					id: "mock-ann-maintenance",
					link: null,
					severity: "maintenance",
					startsAt: new Date(Date.now() - HOUR).toISOString(),
					title: "Planned maintenance",
				},
				{
					audience: "everyone",
					body: `${DEFAULT_SEASON.label} ends soon. Finish your contracts.`,
					createdAt: new Date(Date.now() - HOUR).toISOString(),
					createdBy: "Example Admin",
					endsAt: null,
					id: "mock-ann-season",
					link: "/contracts",
					severity: "info",
					startsAt: new Date(Date.now() + 2 * 24 * HOUR).toISOString(),
					title: `${DEFAULT_SEASON_PARTS.name ?? DEFAULT_SEASON_PARTS.season} ends soon`,
				},
				{
					audience: "game",
					body: "Thanks for joining the Halloween event.",
					createdAt: new Date(Date.now() - 40 * 24 * HOUR).toISOString(),
					createdBy: "Example Admin",
					endsAt: new Date(Date.now() - 20 * 24 * HOUR).toISOString(),
					id: "mock-ann-halloween",
					link: null,
					severity: "info",
					startsAt: new Date(Date.now() - 40 * 24 * HOUR).toISOString(),
					title: "Scream Fortress is over",
				},
			]
		: [];

/** Per merc in the real API; one merc here. */
const annRead = new Map<string, string>();
const annDismissed = new Set<string>();

function answer() {
	drip();
	const now = new Date();
	const live = announcements.filter(
		(entry) =>
			announcementIsLive(entry, now) &&
			announcementShowsOn(entry, "site") &&
			!annDismissed.has(entry.id)
	);
	const all = sortNotifications([
		...notes,
		...live.map((entry) =>
			announcementNotification(entry, annRead.get(entry.id) ?? null)
		),
	]);
	return {
		announcements: [...live].sort(
			(a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)
		),
		items: all.slice(0, NOTIFICATION_LIST_MAX),
		serverTime: now.toISOString(),
		unread: all.filter((item) => !item.readAt).length,
	};
}

function ids(body: unknown): string[] {
	const list = (body as { ids?: unknown } | null)?.ids;
	return Array.isArray(list)
		? list.filter((id): id is string => typeof id === "string")
		: [];
}

function draftOf(body: unknown, base?: Announcement): AnnouncementDraft {
	const value = (body ?? {}) as Partial<AnnouncementDraft>;
	return {
		audience: value.audience ?? base?.audience ?? "everyone",
		body: value.body ?? base?.body ?? "",
		endsAt: value.endsAt === undefined ? (base?.endsAt ?? null) : value.endsAt,
		link: value.link === undefined ? (base?.link ?? null) : value.link,
		severity: value.severity ?? base?.severity ?? "info",
		startsAt: value.startsAt ?? base?.startsAt ?? null,
		title: value.title ?? base?.title ?? "",
	};
}

export async function handleMockNotifications(
	request: Request,
	signedIn: boolean
): Promise<MockAnswer | null> {
	const { pathname } = new URL(request.url);
	const admin = pathname.startsWith("/api/renown/admin/announcements");
	if (!(admin || pathname.startsWith("/api/renown/notifications"))) {
		return null;
	}
	if (mode === "closed") {
		return refuse("Not found", 404);
	}
	if (!signedIn) {
		return refuse("Authentication required", 401);
	}
	const body =
		request.method === "GET" || request.method === "DELETE"
			? null
			: await readJsonBody(request);

	if (admin) {
		const id = decodeURIComponent(pathname.split("/")[5] ?? "");
		const found = announcements.find((entry) => entry.id === id);
		if (request.method === "GET" && !id) {
			return ok({
				announcements: [...announcements].sort(
					(a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
				),
			});
		}
		if (request.method === "DELETE" && found) {
			found.endsAt = new Date().toISOString();
			return ok({ announcement: found });
		}
		if (request.method === "POST" || (request.method === "PATCH" && found)) {
			const draft = draftOf(body, found);
			const problem = announcementDraftProblem(draft);
			if (problem) {
				return refuse(problem, 400);
			}
			const now = new Date();
			const next: Announcement = {
				...draft,
				createdAt: found?.createdAt ?? now.toISOString(),
				createdBy: found?.createdBy ?? "Example Admin",
				id: found?.id ?? `mock-ann-${Date.now()}`,
				startsAt: draft.startsAt ?? now.toISOString(),
			};
			const liveOthers = announcements.filter(
				(entry) => entry.id !== next.id && announcementIsLive(entry, now)
			);
			if (
				announcementIsLive(next, now) &&
				liveOthers.length >= ANNOUNCEMENT_LIVE_MAX
			) {
				return refuse(
					`At most ${ANNOUNCEMENT_LIVE_MAX} announcements can be live at once. Take one down first.`,
					409
				);
			}
			announcements = [
				next,
				...announcements.filter((entry) => entry.id !== next.id),
			];
			return { body: { announcement: next }, status: found ? 200 : 201 };
		}
		return refuse("No such announcement", 404);
	}

	if (pathname === "/api/renown/notifications" && request.method === "GET") {
		return ok(answer());
	}
	const now = new Date().toISOString();
	const asked = ids(body);
	if (
		pathname === "/api/renown/notifications/read" &&
		request.method === "POST"
	) {
		const all = (body as { all?: unknown } | null)?.all === true;
		notes = notes.map((item) =>
			(all || asked.includes(item.id)) && !item.readAt
				? { ...item, readAt: now }
				: item
		);
		for (const entry of announcements) {
			if (all || asked.includes(`${ANNOUNCEMENT_ID_PREFIX}${entry.id}`)) {
				annRead.set(entry.id, annRead.get(entry.id) ?? now);
			}
		}
		return ok(answer());
	}
	if (
		pathname === "/api/renown/notifications/dismiss" &&
		request.method === "POST"
	) {
		notes = notes.filter((item) => !asked.includes(item.id));
		for (const id of asked) {
			if (id.startsWith(ANNOUNCEMENT_ID_PREFIX)) {
				annDismissed.add(id.slice(ANNOUNCEMENT_ID_PREFIX.length));
			}
		}
		return ok(answer());
	}
	return refuse("Not in the mock API", 404);
}
