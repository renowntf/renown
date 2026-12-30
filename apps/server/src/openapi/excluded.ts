import type { ExcludedRoute } from "./spec-types";

// The routes the app registers that the published document leaves out, one
// by one. openapi-routes.test.ts fails when a route is in neither this list
// nor ./operations, so a new route has to be described or listed here.
//   admin: needs a staff role (requireAdmin, or requireArea for the areas
//     a mod may open too).
//   game-server: called by the TF2 plugin with the sync token
//     (requireGameServer), including the /server-* sync family.
//   auth-handler: Better Auth's own routes (Steam sign-in, sessions, and the
//     Polar webhook it mounts), documented by Better Auth.
//   internal: plumbing for the site's own apps, not an API for players.
//   webhook: called by another service with its own signature (Discord's
//     interactions, GitHub's pull requests), not by a player.

export const EXCLUDED_ROUTES: readonly ExcludedRoute[] = [
	{ method: "get", path: "/api/auth/*", reason: "auth-handler" },
	{ method: "post", path: "/api/auth/*", reason: "auth-handler" },

	{ method: "get", path: "/api/renown/admin/announcements", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/announcements", reason: "admin" },
	{
		method: "patch",
		path: "/api/renown/admin/announcements/:id",
		reason: "admin",
	},
	{
		method: "delete",
		path: "/api/renown/admin/announcements/:id",
		reason: "admin",
	},
	{ method: "get", path: "/api/renown/admin/bosses/preview", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/bosses/preview", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/config", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/config", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/rotations", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/rotations", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/enlistments", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/fleet", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/fleet", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/leavers", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/match-ratings", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/server-builds", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/trace", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/me", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/overview", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/players", reason: "admin" },
	{
		method: "get",
		path: "/api/renown/admin/players/:steamId/history",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/players/:steamId/pass",
		reason: "admin",
	},
	{ method: "get", path: "/api/renown/admin/team", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/team/:userId/role",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/team/:userId/second-step/reset",
		reason: "admin",
	},
	{ method: "post", path: "/api/renown/server-trace", reason: "game-server" },
	{ method: "post", path: "/api/renown/server-report", reason: "game-server" },
	{ method: "post", path: "/api/renown/trace/client", reason: "internal" },
	{ method: "post", path: "/api/renown/reports", reason: "internal" },
	// The site says its page is closing (routes/party.ts).
	{ method: "post", path: "/api/renown/party/closed", reason: "internal" },
	// Applications (routes/applications*.ts): a player's own on the apply page,
	// and the staff queue with its limits.
	{ method: "get", path: "/api/renown/applications", reason: "internal" },
	{ method: "post", path: "/api/renown/applications", reason: "internal" },
	{ method: "get", path: "/api/renown/admin/applications", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/applications/:id/answer",
		reason: "admin",
	},
	{
		method: "get",
		path: "/api/renown/admin/applications/limits",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/applications/limits",
		reason: "admin",
	},
	// Workshop creators (routes/creators*.ts): a player's own items, and the
	// staff queue.
	{
		method: "get",
		path: "/api/renown/creators/submissions",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/creators/submissions",
		reason: "internal",
	},
	{ method: "get", path: "/api/renown/admin/creators", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/creators/:id/answer",
		reason: "admin",
	},
	// The trading post (routes/trades*.ts), behind RENOWN_TRADING, and the
	// staff's Trades page.
	{ method: "get", path: "/api/renown/trades", reason: "internal" },
	{ method: "get", path: "/api/renown/trades/partners", reason: "internal" },
	{
		method: "get",
		path: "/api/renown/trades/inventory/:id",
		reason: "internal",
	},
	{ method: "post", path: "/api/renown/trades/offers", reason: "internal" },
	{
		method: "post",
		path: "/api/renown/trades/offers/:id/accept",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/offers/:id/cancel",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/offers/:id/decline",
		reason: "internal",
	},
	{ method: "post", path: "/api/renown/trades/blocks", reason: "internal" },
	{ method: "post", path: "/api/renown/trades/choices", reason: "internal" },
	{ method: "post", path: "/api/renown/trades/reports", reason: "internal" },
	{ method: "post", path: "/api/renown/trades/live", reason: "internal" },
	{ method: "get", path: "/api/renown/trades/live/:id", reason: "internal" },
	{
		method: "post",
		path: "/api/renown/trades/live/:id/join",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/live/:id/leave",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/live/:id/items",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/live/:id/chat",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/live/:id/ready",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/trades/live/:id/confirm",
		reason: "internal",
	},
	{ method: "get", path: "/api/renown/admin/trades", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/trades/rules", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/trades/:id/reverse",
		reason: "admin",
	},
	{ method: "get", path: "/api/renown/admin/trades/reports", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/trades/reports/:id/words",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/trades/reports/:id/close",
		reason: "admin",
	},
	// Tickets (routes/tickets*.ts): a player's own on the account page, the
	// control room's, and the bots' with the bot service token.
	{ method: "get", path: "/api/renown/tickets", reason: "internal" },
	{ method: "get", path: "/api/renown/tickets/:number", reason: "internal" },
	{
		method: "post",
		path: "/api/renown/tickets/:number/messages",
		reason: "internal",
	},
	{
		method: "get",
		path: "/api/renown/tickets/:number/files/:fileId",
		reason: "internal",
	},
	// The support chat (routes/support-chat.ts): a ticket shown live.
	{ method: "get", path: "/api/renown/support/chat", reason: "internal" },
	{
		method: "post",
		path: "/api/renown/support/chat/messages",
		reason: "internal",
	},
	{
		method: "post",
		path: "/api/renown/support/chat/person",
		reason: "internal",
	},
	{ method: "get", path: "/api/renown/admin/tickets", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/tickets/:number", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/tickets/:number/messages",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/tickets/:number/status",
		reason: "admin",
	},
	{ method: "post", path: "/api/renown/bot/tickets", reason: "internal" },
	{ method: "get", path: "/api/renown/bot/tickets", reason: "internal" },
	{
		method: "post",
		path: "/api/renown/bot/tickets/:number/messages",
		reason: "internal",
	},
	{ method: "get", path: "/api/renown/bot/outbox", reason: "internal" },
	{ method: "post", path: "/api/renown/bot/outbox/ack", reason: "internal" },
	{
		method: "get",
		path: "/api/renown/admin/servers/:serverId/access",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/admin/servers/:serverId/access",
		reason: "admin",
	},
	{ method: "get", path: "/api/renown/admin/staff", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/staff/admins", reason: "admin" },
	{
		method: "delete",
		path: "/api/renown/admin/staff/admins/:steamId",
		reason: "admin",
	},
	{ method: "post", path: "/api/renown/admin/staff/bans", reason: "admin" },
	{
		method: "delete",
		path: "/api/renown/admin/staff/bans/:steamId",
		reason: "admin",
	},
	{
		method: "delete",
		path: "/api/renown/admin/staff/ip-bans/:id",
		reason: "admin",
	},
	{ method: "get", path: "/api/game/staff", reason: "game-server" },
	{ method: "post", path: "/api/game/staff/bans", reason: "game-server" },
	{
		method: "post",
		path: "/api/renown/admin/player-missions/:id/takedown",
		reason: "admin",
	},
	{
		method: "delete",
		path: "/api/renown/admin/player-missions/:id/takedown",
		reason: "admin",
	},
	{ method: "get", path: "/api/renown/admin/surges", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/admin/surges/:id/cancel",
		reason: "admin",
	},
	{ method: "put", path: "/api/renown/admin/surges/config", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/surges/start", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/tunables", reason: "admin" },
	{ method: "post", path: "/api/renown/admin/tunables", reason: "admin" },
	{ method: "get", path: "/api/renown/admin/xpromo", reason: "admin" },
	// Chat moderation: requireAdmin through chat-staff.ts.
	{ method: "get", path: "/api/renown/chat/mod", reason: "admin" },
	{
		method: "post",
		path: "/api/renown/timer/runs/:runId/validity",
		reason: "admin",
	},
	{ method: "delete", path: "/api/renown/chat/lines/:id", reason: "admin" },
	{ method: "post", path: "/api/renown/chat/mod/mutes", reason: "admin" },
	{
		method: "delete",
		path: "/api/renown/chat/mod/mutes/:steamId",
		reason: "admin",
	},
	{
		method: "post",
		path: "/api/renown/chat/mod/reports/:id/close",
		reason: "admin",
	},

	{ method: "post", path: "/api/renown/match-rating", reason: "game-server" },
	{ method: "post", path: "/api/renown/motd-ticket", reason: "game-server" },
	{ method: "get", path: "/api/renown/player-config", reason: "game-server" },
	{
		method: "post",
		path: "/api/renown/bars/server-grant",
		reason: "game-server",
	},
	{
		method: "post",
		path: "/api/renown/spell-shop/server-purchase",
		reason: "game-server",
	},
	{ method: "get", path: "/api/renown/server-config", reason: "game-server" },
	{
		method: "post",
		path: "/api/renown/server-heartbeat",
		reason: "game-server",
	},
	{ method: "post", path: "/api/renown/server-leaver", reason: "game-server" },
	{ method: "post", path: "/api/renown/server-live", reason: "game-server" },
	{
		method: "post",
		path: "/api/renown/server-live/radar",
		reason: "game-server",
	},
	{ method: "post", path: "/api/renown/server-loadout", reason: "game-server" },
	{ method: "post", path: "/api/renown/server-picks", reason: "game-server" },
	{
		method: "get",
		path: "/api/renown/server-picks/:pickRoundId",
		reason: "game-server",
	},
	{
		method: "post",
		path: "/api/renown/server-picks/:pickRoundId/choices",
		reason: "game-server",
	},
	{ method: "post", path: "/api/renown/server-chat", reason: "game-server" },
	{
		method: "get",
		path: "/api/renown/server-chat/poll",
		reason: "game-server",
	},
	{ method: "post", path: "/api/renown/server-robots", reason: "game-server" },
	{ method: "post", path: "/api/renown/server-sync", reason: "game-server" },
	{ method: "post", path: "/api/renown/server-weapons", reason: "game-server" },
	{
		method: "get",
		path: "/api/renown/server-workshop-mission",
		reason: "game-server",
	},
	{ method: "get", path: "/api/renown/surges/server", reason: "game-server" },
	{ method: "post", path: "/api/renown/timer/runs", reason: "game-server" },

	// Discord's interactions endpoint for the Renown bot's slash commands,
	// signed with the application's Ed25519 key.
	{ method: "post", path: "/api/discord/interactions", reason: "webhook" },
	// GitHub's pull request deliveries, signed with the webhook secret (HMAC
	// SHA-256), which recheck the Contributor badge.
	{ method: "post", path: "/api/github/webhook", reason: "webhook" },
	// The words of the bot's picture cards, which the site draws for Discord.
	{ method: "get", path: "/api/discord/card", reason: "internal" },

	// The AI chat of the site's assistant.
	{ method: "post", path: "/ai", reason: "internal" },
];
