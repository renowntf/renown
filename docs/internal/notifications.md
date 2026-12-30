# Notifications and announcements: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Renown tells a merc when something happens to them, the way TF2's main menu does: a small card slides in ("You have a new trade offer", "New item acquired!"), the bell counts what is unread, and the list keeps the last month. Admins can post announcements for everyone, shown as a banner on the site and as a HUD notice and chat line on the game servers.

The contract lives in `packages/game-data/src/notifications.ts`, which imports nothing, so the API, the plugin tools and the site share one copy: the kinds, `RenownNotification`, `Announcement`, `AnnouncementDraft`, `NotificationsAnswer`, the draft check and the limits. The API side is `apps/server/src/notification-store.ts`, `announcement-store.ts`, `notification-answer.ts`, `notification-producers.ts` and `routes/notifications.ts`. Tests: `notifications-routes.test.ts` and `notifications-producers.test.ts`.

## Rules

- **One list, two sources.** A merc's own notifications, and the live site announcements listed as `announcement:<id>`. Reading and dismissing work the same for both, and an announcement's marks are that merc's only.
- **Kept 30 days** (`NOTIFICATION_KEEP_DAYS`), read or not. A merc keeps at most 200 (`NOTIFICATION_STORE_MAX`); past that the oldest go first. One answer lists the newest 50 (`NOTIFICATION_LIST_MAX`).
- **Expired cards go.** A card with `expiresAt` (a party invite nobody answered, a held match) is not listed or counted after it.
- **Never twice.** Every producer passes a `dedupeKey`. A `contract_complete` is keyed by the period its payout belongs to (`period` in `contractXp`), so yesterday's and today's payout of one contract are two cards. The same key for the same merc never notifies again, so a retried sync or a coin struck twice is one card. A dismissed card is kept until it ages out, so its event cannot come back. The site makes some notices itself until the API sends its own copy (a party invite, a trade offer). Reading or dismissing one marks every copy the page knows (`apps/web/src/components/notifications/notification-copies.ts`). A join of your party is told once too: the site's own notice and the API's copy count as one, and a real second join is told again.
- **No mark is lost.** A read or dismiss that did not reach the API is sent again after the next good answer. Every request of the bell ends after 10 seconds, so one that hangs never stops it.
- **One card on screen.** On every size, one notice shows at a time (`frontCard` in `notification-view.ts`): a ready match, then the next match's running clock, then the oldest notice that waits for an answer, then the next match's offer, then the newest news. "3 more" above it opens the bell's list. News waits while a toast is up, and closing one piece of news puts the rest of the news away too; the bell keeps it all.
- **Never in the way.** `notify` never throws. A notification that cannot be written is logged and skipped, and the feature that called it carries on. A sync is never refused because of notifications.
- **Nothing sold, nothing in combat.** Notifications only tell; every reward is paid by its own feature.

## Kinds

| Kind | Category | Sent when | Link |
| --- | --- | --- | --- |
| `party_invite` | Party | A friend invites you to their party. Accept / Decline, `data.partyId` and `data.inviteId`, expires with the invite (10 minutes). Taking or turning down the invite closes the card. | `/play` |
| `party_joined` | Party | Someone joined your party. | `/play` |
| `party_removed` | Party | The leader removed you, or you were away for 5 minutes and dropped out. | `/play` |
| `queue_ready` | Party | The queue holds a slot for you on a server. Expires with the hold. | `/play` |
| `achievement` | Progress | A coin is struck (on the sync that announces it). | `/records?view=achievements` |
| `contract_complete` | Progress | A contract, daily order or weekly operation pays its XP. | `/contracts` |
| `level_up` | Progress | Your season pass level goes up. | `/pass` |
| `badge` | Items | A Years of Service club badge. | `/locker` |
| `item_received` | Items | Team Fortress's birthday party gifts, recruitment drive rewards. | `/locker` |
| `recruit_joined` | Community | A recruit enlisted through your call-up link. | `/enlist#drive` |
| `community_goal` | Community | A community goal you fought in is settled: how it ended, your contributor tier and XP. One per merc who took part. | none |
| `surge_starting` | Community | A surge event starts within 10 minutes, for a merc who turned on "Remind me" on the lobby's surge ticket. `data.surgeId`, expires with the event. Cancelling the event closes the card. | `/play` |
| `trade_offer`, `trade_accepted`, `trade_declined`, `trade_countered`, `trade_invite` | Trades | Ready for the trade API (below). | |
| `honor` | Progress | Not sent yet: the API has no honours. | |
| `announcement` | Announcements | An admin's announcement, listed for everyone. | its own |

Wording is short and in TF2's voice: "Example Saxton invited you to their party.", "Scrap Merchant: Gravel coin struck. +100 XP", "New item acquired: Party Hat."

## Routes (signed-in merc)

All answer 401 to a guest, like the other player routes; the site then hides the bell. A merc without a Steam ID gets the announcements only.

- `GET /api/renown/notifications` answers `NotificationsAnswer` - `items` (newest first, not dismissed, not expired), `unread` (across everything kept, not only the items listed), `announcements` (live, audience everyone or site, not dismissed by this merc, for the banner) and `serverTime`. `?since=<iso>` lists only newer items; `unread` stays the full count.
- `POST /api/renown/notifications/read` with `{ "ids": [...] }` or `{ "all": true }`.
- `POST /api/renown/notifications/dismiss` with `{ "ids": [...] }`.

"Mark all read" on the site compares the API's notices with the last answer's `serverTime`, never the device clock. The notices the site makes itself are marked by id. Ages, end times and the notices the site makes itself read the API's clock too: `apps/web/src/components/site-clock.ts` takes it from the notifications and party answers, so a device clock that is minutes off changes nothing.

Both writes take JSON from Renown only and answer the new `NotificationsAnswer`. Ids starting with `announcement:` mark that announcement for this merc only. An id that is not the merc's own changes nothing.

## Browser notifications

The same notifications, sent to a merc's own browsers while renown.tf is closed. Off until the server has its keys (`infra/dokploy/README.md`, "Browser notifications"): the routes answer 404, `/account` shows no setting and nothing is sent.

- **Sending** (`apps/server/src/push`). `notifyDb` hands every notification it writes to `pushSoon`, which it never waits for. An announcement for everyone is sent by a round every 30 seconds, once (`pushedAt`), and only when it started in the last hour. The round saves its place before each 100 browsers (`pushing`): after a restart another round goes on from there, for a day, and no browser gets it twice. The browsers of the batch that was cut short may miss it.
- **Someone's own words stay on the site.** A producer whose body quotes a person passes `pushBody`, the line the browser shows instead (a chat mention, a ticket answer).
- **Switches** (`packages/game-data/src/notification-push.ts`), one per category and account: Party, Items and Announcements start on, Community and Progress off. Trades get one when the trade API sends its first notification: add `trades` to `PUSH_CATEGORIES` then. When an email account joins a Steam account, its switches move along and those the Steam account set itself win; its browsers do not move, so the merc turns each one on again.
- **Urgency.** A kind whose card is sticky (a ready match, a party invite) goes with high urgency. No message outlives its notification.
- **Whose browser.** One document per browser in `renown_push_subscriptions`, with the account and the session that turned it on. It goes when the merc turns it off, when that session is gone or ran out (signing out ends it), and when the push service says so. A sign-out that did not work leaves it on. The account's ten latest browsers are kept.
- **Shown once** (`apps/web/public/sw/push.js`). The tag is the notification's id. A page in front of the merc shows its card instead; Safari always shows both. What is read, dismissed or over on the site is cleared from the device the next time the site is open there.
- **Routes** (signed in): `GET /api/renown/notifications/push` answers `PushAnswer`; `POST` to `/subscribe` (the browser's `PushSubscription`), `/unsubscribe` (`{ "endpoint": "..." }`) and `/settings` (the switches to change) answer the new one. Only the known push services are taken as an address.
- **Live check.** The "Push check" workflow (`tools/push-check.ts`, by hand) sends a test message to Google Chrome on Windows and Linux through the real push service, with the sender above, and looks at what shows and what a click opens. Signed out: it covers neither `/account` nor who gets what.

## Announcements (admin)

Same admin role as `/api/renown/admin/config`.

- `GET /api/renown/admin/announcements` answers `{ announcements }`, every one, newest first, also the ones taken down. Each has `updatedAt`, the version a change is made from.
- `POST /api/renown/admin/announcements` with an `AnnouncementDraft`, checked by `announcementDraftProblem`. A null `startsAt` starts it now; a null `endsAt` runs it until taken down. Answers 201 with `{ announcement }`. An optional `key` (a UUID, one per draft on the page) becomes its id: the same post sent again answers the announcement that is there, and another draft under a used key is refused with 409. The page keeps what is typed, with its key, for the signed-in account in that tab until it is posted. Edit has a form of its own, so a new announcement that is half written waits behind it.
- `PATCH /api/renown/admin/announcements/:id` with any fields of the draft and the `updatedAt` that was read. The changed draft is checked again. When the announcement was changed or taken down since, nothing is saved: 409 with a message, and the page shows the newest version.
- `DELETE /api/renown/admin/announcements/:id` takes it down: its end is set to now and the record stays.

`createdBy` is the admin's display name, never a Steam ID ("Admin" when the name looks like one). At most `ANNOUNCEMENT_LIVE_MAX` (5) are live at any moment: a create or change that would make a sixth live at some point of its window is refused with 409 and a message saying so. Audience `site` shows on the site only, `game` on the game servers only, `everyone` on both.

## Game servers

- **Announcements.** The heartbeat answer (`POST /api/renown/server-heartbeat`, every 30 seconds and on map start) carries `announcements` - the live ones for audience everyone or game, as `{ id, title, body, link, severity }`. The list is read at most every 15 seconds per API process. When it cannot be read the field is left out and the plugin keeps what it had.
- **Unread count.** The sync answer carries `notifications: { unread }` for the merc, the same count as the bell (null when it cannot be read).
- **Plugin** (`renown/notifications.inc`). Each live announcement is shown to every player once per map as a TF2 HUD notice (stocksoup `hud_notify.inc`) and in chat, where a long text takes a few lines; players who join later see the live ones 20 seconds after joining. On the first sync answer after a merc joins, a merc with something unread hears "You have N new notifications at renown.tf." once. `renown_notifications 0` turns both off. An API without these fields sends nothing and nothing is shown.

## Calling `notify` from a new feature

```ts
import { notify, notifyDb } from "./notification-store";

// In an Effect handler: it never fails.
yield* notify(steamId, {
  kind: "item_received",
  body: "New item acquired: Santa Hat 2026",
  link: "/locker",
  dedupeKey: `smissmas-hat:${steamId}:2026`,
});

// Inside a database.run(async (db) => ...) block: it never rejects.
await notifyDb(db, steamId, { kind: "badge", body: "New badge: One-Year Club.", dedupeKey: "badge:one-year-club" }, now);
```

Only `kind` and `body` are needed. `title` defaults to the kind's heading, `actions` to the kind's own buttons (`defaultNotificationActions`). `data` holds the ids the buttons need. `expiresAt` hides the card after that time. `pushBody` is what a browser shows instead of a `body` that quotes someone. Pick a `dedupeKey` that names the event (the coin, the invite, the payout period), not the moment, unless the moment is the event. Put the producer's wording in `notification-producers.ts` next to the others.

### The trade API

Trades have no API yet. When they land, the trade routes call `notify` for the merc on the other side:

| Event | Kind | Example body | Data | Dedupe key |
| --- | --- | --- | --- | --- |
| An offer is sent | `trade_offer` | "You have a new trade offer from Saxton" | `offerId` | `trade_offer:<offerId>` |
| The offer is accepted | `trade_accepted` | "Saxton accepted your trade." | `offerId` | `trade_accepted:<offerId>` |
| The offer is declined | `trade_declined` | "Saxton declined your trade." | `offerId` | `trade_declined:<offerId>` |
| A counter offer | `trade_countered` | "Saxton sent a counter offer." | `offerId` | `trade_countered:<offerId>:<round>` |
| A live trade request | `trade_invite` | "Saxton wants to trade." | `inviteId`, `expiresAt` | `trade_invite:<inviteId>` |

Link to `/items#trade`, as the site's own trade notices do (`TRADE_LINK` in `notification-producers.ts`). There is no `/trade` page. When an offer is answered, close its cards with `closeNotifications(db, steamId, { kind: "trade_offer", dataKey: "offerId", dataValue: offerId }, now)`.
