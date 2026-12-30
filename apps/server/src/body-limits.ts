// The largest body each write endpoint accepts, in bytes, and the error a
// larger one gets (413). index.ts mounts them; the OpenAPI document
// (openapi/document.ts) lists the same 413 answer on the routes they cover.
// A path ending in "/*" covers every route under it.
//
// Paths are written out, not imported from the route modules: those load the
// server's environment, and the OpenAPI generator reads this file without
// one. openapi-routes.test.ts fails when a limit covers no registered route.

export interface BodyLimit {
	readonly error: string;
	readonly maxSize: number;
	readonly path: string;
}

export const BODY_LIMITS: readonly BodyLimit[] = [
	{
		error: "Error report is too large",
		maxSize: 32_768,
		path: "/api/renown/trace/client",
	},
	{
		// The report and up to three screenshots or logs (tickets/ticket-files.ts).
		error: "Report is too large: attach at most three files of 4 MB",
		maxSize: 13 * 1024 * 1024,
		path: "/api/renown/reports",
	},
	{
		error: "Reply is too large: attach at most three files of 4 MB",
		maxSize: 13 * 1024 * 1024,
		path: "/api/renown/tickets/*",
	},
	{
		error: "Message is too large",
		maxSize: 16_384,
		path: "/api/renown/support/*",
	},
	{
		error: "Answer is too large",
		maxSize: 16_384,
		path: "/api/renown/admin/tickets/*",
	},
	{
		error: "Bot request is too large",
		maxSize: 16_384,
		path: "/api/renown/bot/*",
	},
	{
		error: "Trace batch is too large",
		maxSize: 262_144,
		path: "/api/renown/server-trace",
	},
	{
		error: "Report is too large",
		maxSize: 4096,
		path: "/api/renown/server-report",
	},
	{
		error: "Sync payload is too large",
		maxSize: 1_000_000,
		path: "/api/renown/server-sync",
	},
	{
		error: "Heartbeat payload is too large",
		maxSize: 16_384,
		path: "/api/renown/server-heartbeat",
	},
	{
		error: "Loadout report is too large",
		maxSize: 16_384,
		path: "/api/renown/server-loadout",
	},
	{
		error: "Bar grant is too large",
		maxSize: 4096,
		path: "/api/renown/bars/server-grant",
	},
	{
		error: "Spell purchase is too large",
		maxSize: 1024,
		path: "/api/renown/spell-shop/server-purchase",
	},
	{
		error: "Leaver report is too large",
		maxSize: 1024,
		path: "/api/renown/server-leaver",
	},
	{
		error: "Live match payload is too large",
		maxSize: 131_072,
		path: "/api/renown/server-live",
	},
	{
		error: "Live radar payload is too large",
		// Room for Attack on Teufort's cart track and points (radar_objective.inc).
		maxSize: 24_576,
		path: "/api/renown/server-live/radar",
	},
	{
		error: "MOTD ticket request is too large",
		maxSize: 4096,
		path: "/api/renown/motd-ticket",
	},
	{ error: "Pick is too large", maxSize: 1024, path: "/api/renown/pick" },
	{
		error: "Pick round is too large",
		maxSize: 16_384,
		path: "/api/renown/server-picks",
	},
	{
		error: "Pick choices are too large",
		maxSize: 4096,
		path: "/api/renown/server-picks/*",
	},
	{
		error: "Timed run is too large",
		maxSize: 32_768,
		path: "/api/renown/timer/runs",
	},
	{
		error: "Mark is too large",
		maxSize: 2048,
		path: "/api/renown/timer/runs/:runId/validity",
	},
	{
		error: "Robot report is too large",
		maxSize: 65_536,
		path: "/api/renown/server-robots",
	},
	{
		error: "Weapon report is too large",
		maxSize: 262_144,
		path: "/api/renown/server-weapons",
	},
	{
		error: "Admin configuration is too large",
		maxSize: 250_000,
		path: "/api/renown/admin/config",
	},
	{
		error: "Server access is too large",
		maxSize: 8192,
		path: "/api/renown/admin/servers/*",
	},
	{
		error: "Server cap is too large",
		maxSize: 1024,
		path: "/api/renown/admin/fleet",
	},
	{
		error: "Profile payload is too large",
		maxSize: 16_384,
		path: "/api/renown/profile",
	},
	{
		error: "Spell purchase payload is too large",
		maxSize: 4096,
		path: "/api/renown/spell-shop/purchase",
	},
	{
		error: "Token pick is too large",
		maxSize: 1024,
		path: "/api/renown/token-claims",
	},
	{
		error: "Enlistment is too large",
		maxSize: 4096,
		path: "/api/renown/enlistment",
	},
	{
		error: "Drive report is too large",
		maxSize: 1024,
		path: "/api/renown/enlistment/drive",
	},
	{
		error: "Showcase is too large",
		maxSize: 4096,
		path: "/api/renown/showcase",
	},
	{
		error: "Match rating is too large",
		maxSize: 4096,
		path: "/api/renown/match-rating",
	},
	{
		error: "Rating is too large",
		maxSize: 1024,
		path: "/api/renown/ratings/*",
	},
	{
		error: "Matchmaking settings are too large",
		maxSize: 1024,
		path: "/api/renown/matchmaking-settings",
	},
	{
		error: "Queue request is too large",
		maxSize: 4096,
		path: "/api/renown/queue",
	},
	{
		error: "Queue request is too large",
		maxSize: 4096,
		path: "/api/renown/queue/leave",
	},
	{
		error: "Party request is too large",
		maxSize: 4096,
		path: "/api/renown/party/*",
	},
	{
		error: "Post-match request is too large",
		maxSize: 1024,
		path: "/api/renown/post-match/*",
	},
	{
		error: "Click is too large",
		maxSize: 1024,
		path: "/api/renown/xpromo/click",
	},
	{
		error: "Vote is too large",
		maxSize: 1024,
		path: "/api/renown/community-goals/*",
	},
	{
		error: "Claim is too large",
		maxSize: 1024,
		path: "/api/renown/season-pass/claim",
	},
	{
		error: "Notification request is too large",
		maxSize: 16_384,
		path: "/api/renown/notifications/*",
	},
	{
		error: "Announcement is too large",
		maxSize: 8192,
		path: "/api/renown/admin/announcements",
	},
	{
		error: "Announcement is too large",
		maxSize: 8192,
		path: "/api/renown/admin/announcements/*",
	},
	{
		error: "Surge request is too large",
		maxSize: 1024,
		path: "/api/renown/surges/*",
	},
	{ error: "Chat line is too large", maxSize: 4096, path: "/api/renown/chat" },
	{
		error: "Chat request is too large",
		maxSize: 4096,
		path: "/api/renown/chat/*",
	},
	{
		error: "Chat line is too large",
		maxSize: 4096,
		path: "/api/renown/server-chat",
	},
	{
		error: "Surge settings are too large",
		maxSize: 8192,
		path: "/api/renown/admin/surges/*",
	},
	{
		error: "The mission is too large",
		maxSize: 40_000,
		path: "/api/renown/mission-maker/*",
	},
	{
		error: "The takedown is too large",
		maxSize: 2048,
		path: "/api/renown/admin/player-missions/*",
	},
	{
		error: "Trade is too large",
		maxSize: 8192,
		path: "/api/renown/trades/*",
	},
	{
		error: "Trade change is too large",
		maxSize: 32_768,
		path: "/api/renown/admin/trades/*",
	},
	{
		error: "The change is too large",
		maxSize: 2048,
		path: "/api/renown/admin/players/*",
	},
	{
		// Both lists of a change, each a full server of SteamID64s.
		error: "The list is too large",
		maxSize: 4096,
		path: "/api/renown/private-server/*",
	},
	{
		// Starting a workshop mission: an empty object.
		error: "The request is too large",
		maxSize: 1024,
		path: "/api/renown/player-missions/*",
	},
	{
		error: "Interaction is too large",
		maxSize: 65_536,
		path: "/api/discord/interactions",
	},
	{
		error: "Link request is too large",
		maxSize: 1024,
		path: "/api/renown/discord/link",
	},
	{
		error: "Link request is too large",
		maxSize: 1024,
		path: "/api/renown/discord/link/*",
	},
	{
		error: "Delivery is too large",
		maxSize: 1_048_576,
		path: "/api/github/webhook",
	},
	{ error: "AI request is too large", maxSize: 200_000, path: "/ai" },
];

/**
 * The body limit that covers a route path (`/api/renown/party/:x` style), as
 * Hono matches the patterns above: exact, or anything under a "/*" prefix.
 */
export function bodyLimitFor(routePath: string): BodyLimit | undefined {
	return BODY_LIMITS.find(({ path }) =>
		path.endsWith("/*")
			? routePath.startsWith(path.slice(0, -1))
			: routePath === path
	);
}
