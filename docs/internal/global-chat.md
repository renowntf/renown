# Global chat and live counts: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Renown has one chat for everyone: a merc writes on renown.tf or types `!g hello` on a game server, and every open chat and every server shows the line at once. Next to it the site shows live counts: how many mercs queue, play and have the chat open. Nothing asks on a timer. The API pushes each change over one event stream per tab, and each game server holds one request open for the lines written elsewhere.

The contract lives in `packages/game-data/src` - `chat.ts` (lines, limits, refusals), `chat-moderation.ts` (mutes, reports, the admin view), `events.ts` (the stream) and `live-counts.ts`. The API side is `apps/server/src/chat/`, `routes/chat.ts`, `routes/chat-moderation.ts`, `routes/chat-game.ts`, `routes/events.ts`, `routes/live-counts.ts` and `live-counts.ts`. The site side is `apps/web/src/components/chat/` and `components/admin/admin-chat.tsx`. Tests: `chat-routes.test.ts`, `chat-moderation-routes.test.ts`, `chat-stream.test.ts`, `chat-game-routes.test.ts`, `live-counts-routes.test.ts`, and on the site `chat-view.test.ts`, `chat-render.test.tsx` and `event-stream.test.ts`.

## Rules

- **Everyone reads, a signed-in merc writes.** A guest gets the lines and nothing else. Writing and reporting need a session with a linked Steam ID. The writer is always the session's own account: the request body carries the text only.
- **The API enforces every limit.** A line is at most 300 characters after cleaning (`CHAT_TEXT_MAX`). A merc writes at most 1 line in 2 seconds and 6 in 30 seconds; one network address at most 4 in 2 seconds and 24 in 30 seconds. A line takes its place in the limit before anything is read, so lines sent at the same moment cannot all pass, and gives it back when it is refused for another reason. The same line twice within 30 seconds is refused. The network address is the one the edge proxy reports in `X-Renown-Client-IP` and nothing a visitor sends; without that header all visitors count as one address (see the private deployment runbook in renown-ops). The word filter (`chat-blocklist.ts`) runs on every line. The site shows the same limits only to save a round trip.
- **Text is text.** Color codes and control characters are cut before a line is stored. The site puts a line, a name, a quote and a server's name on the page as text nodes only. An emote is a picture from the site's own list, a mention is the handle in bold, and a link stays plain text.
- **A picture comes from Steam only.** A line carries its writer's picture only when it is on one of Steam's avatar hosts. Any other account picture is left out, so no other host learns who reads the chat.
- **A private server is not named.** A line written on a private server shows "Private server" and no map, and a merc who plays on one has no in-game badge, as the site leaves a private server out of every list.
- **Kept 14 days** (`CHAT_KEEP_DAYS`). The chat opens with the newest 200 lines (`CHAT_PAGE_SIZE`); older pages are read with `?before=<line id>`. When the site reads the newest page again, that page is the truth about its own stretch: a line that is not on it was removed. Older lines stay only when no gap opened before the page.
- **A muted or banned merc cannot write**, on the site or from a game. The refusal says so with the reason the admin gave. The merc sees "by Admin", never the admin's name.
- **A merc staff gagged on a game server cannot write** in the global chat from that server. The server refuses the line itself (`IsRenownGagged` in `renown/global_chat.inc`), and the API never sees it.
- **Nothing sold, nothing in combat.** The chat only talks.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `GET /api/renown/chat` | anyone | `ChatAnswer` - `lines`, `hasOlder` and `me` (null for a guest; else `canPost`, `handle`, `moderator`, `mute`, `steamId`). |
| `POST /api/renown/chat` | signed-in merc with a Steam ID | `{ text, replyTo? }`. Answers 201 with `{ line }`, or a `ChatPostRefusal` with `reason` - `guest` (401), `no-steam` (403), `muted` (403), `rate` (429, with `retryAfterSeconds` and `Retry-After`), `invalid` (400). |
| `POST /api/renown/chat/report` | signed-in merc with a Steam ID | `{ lineId, reason, note? }`. One report per line and merc, never on your own line. |
| `GET /api/renown/chat/party` | signed-in merc with a Steam ID | `PartyChatAnswer` - `lines`, `hasOlder` and `partyId` (null and no lines for a merc in no party). Only lines written since the merc joined the party. |
| `POST /api/renown/chat/party` | signed-in merc with a Steam ID | `{ text }`. The global chat's checks (chat-post.ts `withChatTurn`, `muteRefusal`): same text rules, the same rate places, mutes, a repeat check within the party. No mentions, replies or notices. 409 `You are not in a party`. Lines in `renown_party_chat_lines` with `partyId`, TTL 14 days, pushed as `party.chat.line` on `party:<partyId>`. |
| `GET /api/renown/live-counts` | anyone | `LiveCounts` - `queued`, `playing`, `inChat`, and per playlist and server. A server's `changedAt` moves when its address, status or held slots (the queue's too) change; the counts never say which, and the page then reads the server list again. |
| `GET /api/renown/events?topics=...` | anyone | The event stream (below). |

Writes take JSON from Renown's own pages only.

## Event stream

`GET /api/renown/events?topics=chat,live-counts&tab=<id>` is a Server-Sent Events stream. Public topics are `chat` and `live-counts`; a signed-in merc may also follow `chat:me`, which carries their own mute and nothing of anyone else. A stream carries no reporter, no admin name and no other merc's standing.

- The first message is `stream.ready` with the newest event id. A reconnect sends `Last-Event-ID` (or `lastEventId=`) and gets what it missed from the last 5 minutes; when that is not possible the stream says `stream.reset` and the page reads the chat again.
- A comment line every 25 seconds keeps proxies from closing a quiet stream.
- Limits: 6 streams per account (or per address for guests), 24 per network address across accounts, 2000 in all. One more answers 429 with `Retry-After: 30`. A tab that opens a new stream ends its old one.
- A stream ends when the tab goes, when a write to it fails, or when the API stops. Its listener and its place in the limits go with it.
- `party:<partyId>` carries the party chat. Only members may follow it, and like `live:<serverId>` a failed check leaves the topic out instead of refusing the stream, since the same stream carries the global chat. The site follows it while the merc is in a party of two or more, panel open or not, to count unread party lines.
- `support:me` tells a signed-in account, Steam linked or not, that one of its support tickets changed; `tickets` tells it of every ticket, to admins with a passed second step only. Any other reader gets 401 or 403. The event `ticket.changed` holds the ticket's number and no text: the page reads the ticket again, and that read checks whose it is.
- `inChat` counts the open streams that follow `chat`. The site follows it only while the panel is open.

## Moderation (admin)

Every route below checks the admin role first, the same role as `/api/renown/admin/config` - a guest and a signed-in merc both get 403. Each action is written to a log with the admin's account.

- `GET /api/renown/chat/mod` answers `ChatModAnswer` - the reports that wait, the mutes and bans in force, and the last 100 log entries. A report whose writer is muted or banned already says so in `writer`.
- `DELETE /api/renown/chat/lines/:id` with `{ reason? }` removes a line for everyone and closes its reports. Replies then quote "This line was removed" in place of its words, and the notices about the line leave the bells of the mercs it named or answered. The log keeps what it said.
- `POST /api/renown/chat/mod/mutes` with `{ steamId, minutes, reason }` mutes for 1 to 43200 minutes (30 days); `minutes: null` bans from chat. An admin cannot mute themselves. A merc whose mute or ban lasts longer keeps it: the answer is 409 with `{ error, standing }`, and only a second request with the `at` of that standing as `over` replaces it.
- `DELETE /api/renown/chat/mod/mutes/:steamId` lifts it. `?at=` names the one the page showed by its time: when another one stands now, the answer is 409 and nothing is lifted.
- `POST /api/renown/chat/mod/reports/:id/close` closes a report with no action.

The admin page (`/admin`, section "Chat moderation") shows the same view. In the chat itself an admin has Delete and Mute on each line.

## Game servers

Both routes need the sync token and a server id from the allow-list, like every game server route. Without the token they answer 503 and look at nothing.

- `POST /api/renown/server-chat` with `{ serverId, steamId, name, text, classId? }` is a merc's `!g` line. It can also carry how the merc looks in that server's chat: `nameColor`, `nameColor2` (the second half of the name, for a two-colour paint), `title` and `titleColor`; the other servers get them back with the line. It takes the same checks as a line from the site: mutes and bans, the rate limit, the length and the word filter. The answer is `{ line }` as the server prints it (`{ id, name, source, system, text }`), or the refusal.
- `GET /api/renown/server-chat/poll?serverId=<id>&after=<line id>` answers `{ last, lines }` - the lines written anywhere but on this server. With none to give, the request is held until a line is written or 25 seconds pass. Without `after` it answers the newest id only, so a server that just started replays nothing. One held request per server: a new one ends the one before it.

The plugin side is `renown/global_chat.inc`, as below.

| Convar or command | Default | Meaning |
| --- | --- | --- |
| `!g <message>`, `/g <message>`, `!global <message>` | | Write in the global chat. `/g` keeps the command itself out of the local chat. |
| `renown_global_chat` | `1` | Global chat on this server (1/0). |

The server tells the merc the API's own reason when a line is refused ("You are muted in chat", "Slow down. You can write again in 2 s."). A line from elsewhere is printed as `[Global] Name (Web): text`, or with the name of the server it was written on; a long line is printed in pieces. The server asks for lines only while a human is connected, waits 5 seconds to a minute after a failed request, and starts from the newest line after it was empty for two minutes. A map change is shorter than that: the lines written while nobody was in the game are asked for again when the first merc is in. It needs REST in Pawn, `renown_sync_url`, the sync token and `renown_server_id`; without them `!g` says the chat is not set up.
