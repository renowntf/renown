# Birthdays and gifts: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

Mercs can put their birthday on file. Every year a gift-wrapped Mann Co. crate waits for them on their birthday week, and friends each send a slice of cake. On 24 August every server throws TF2's own birthday party.

The rules live in `packages/game-data/src/birthdays.ts`, which imports only the calendar helpers and the release dates, so the API, the plugin tools and the site share one copy. Tests: `packages/game-data/tests/birthdays.test.ts`.

## Rules

- **Month and day only.** Renown never asks for or stores the year. A 29 February birthday is celebrated on 28 February in other years.
- **Private by default.** With `show` off, nothing about the birthday is public, not even the balloon, which would give the date away. Steam friends who are mercs always see it, so they can send cake.
- **Change once a year.** After setting it, the birthday can be changed again 365 days later, so nobody collects two crates in a year.
- **The birthday week** opens the day before the birthday (UTC) and runs six days past it, so it has started on the merc's own day in every timezone.
- **Earned, never sold, no combat.** Every gift is XP, Australium bars, a cosmetic or a title.

## The gift crate

One crate per birthday, opened on the site during the birthday week. A crate not opened that week is not kept. Every crate holds:

| Gift | What it does |
| --- | --- |
| Birthday Boost | Double XP from contracts and play for 24 hours from opening |
| 27 Australium bars | For the Mann Co. Catalog |

And a keepsake for each of the first five birthdays with Renown:

| Birthday | Keepsake | Catalog kind |
| --- | --- | --- |
| 1st | Party Hat | `hat` |
| 2nd | Noise Maker: Birthday (no sound yet) | `noisemaker` |
| 3rd | Birthday Balloons | `profileEffect` |
| 4th | Paint: Frosting | `paint` |
| 5th | Unusual: Party Confetti, and the title Party Animal | `unusual`, `title` |

Each keepsake, the title and the Cake Day nameplate is an item of the cosmetics catalog (`packages/game-data/src/cosmetics/keepsakes.ts`) with the gift's id. Its reward grant makes it owned, also one given before the item was in the catalog, and it is worn from the Loadout. None is sold or traded.

From the sixth on the crate holds the yearly gifts and another candle on the cake. All week a small party hat sits on the merc's face in their friends' list on the Gifts tab, and with `show` on their public profile has a balloon beside the birthday. Their card changes only by what they wear.

## Cake from friends

During the birthday week each Steam friend who is a merc can send one slice. A cake has eight.

- Each slice pays the birthday merc **+100 XP**; the friend gets **+50 XP** for sending it.
- All eight make a whole cake: **+500 XP**, and the first time, the **Cake Day** nameplate.
- One merc can send at most 10 slices a day.
- When the answer to a slice gets lost, the page reads the status once and shows the slice as sent if it was. The crate does the same.

## Team Fortress's birthday

The first Team Fortress came out on 24 August 1996, Team Fortress 2 on 10 October 2007. TF2 keeps 24 August as Team Fortress's birthday, so from 23 to 25 August (UTC) every Renown server sets `tf_birthday 1`: party hats on every merc, balloons and confetti in place of gibs. The site strings bunting across the top of every screen. The Gifts tab and the wire state both ages with the game named, from `tfBirthdayAges` in `packages/game-data/src/tf-birthday-ages.ts`: the years since the first Team Fortress, and the age Team Fortress 2 turns on 10 October. Every merc who plays one mission during the party gets a Party Hat (or 9 more bars if they have one) and 9 Australium bars, once a year.

## API

Built in `apps/server/src/birthday-store.ts` and `routes/birthday.ts`. Tests: `apps/server/src/birthday-routes.test.ts`. Birthdays need a Steam sign-in (409 without one); writes take requests from Renown's own site only (403 otherwise).

All answers for the signed-in merc are the whole `BirthdayStatus` from `birthdays.ts`.

| Route | Body | Does |
| --- | --- | --- |
| `GET /api/renown/birthday` | | The status. First gives any gift the last opened crate still owes, once: crates were once marked open before their gifts were written. The wallet (`GET /api/renown/cosmetics/me`) does the same |
| `PUT /api/renown/birthday` | `{ month, day, show }` | Sets it. 400 if `cleanBirthday` refuses it, 409 before `changeableAt`. The same date with only `show` changed is always allowed |
| `POST /api/renown/birthday/open` | | Opens this year's crate. 409 unless `giftState` is `ready`. Grants the gifts once, then sets `openedAt`, `boostUntil` and adds 1 to `celebrated`. A press that broke off can be made again: only the missing gifts are paid |
| `POST /api/renown/birthday/cake` | `{ steamId }` | Sends that friend a slice. 409 unless Steam says they are friends, the friend has a birthday on file and is in their birthday week, this merc has not sent them one this birthday, the cake has fewer than eight slices, and this merc has sent fewer than 10 today. A slice already sent whose XP did not all arrive is paid out by a second press |

The public player answer (`/api/renown/timer/players/:steamId`) adds `birthday` (the date) and `birthdayToday` (true in the week) only when the merc has `show` on; otherwise both are null and false. It also adds `serviceSince`, the merc's first day for Years of Service.

### Where gifts go

| Collection | Holds |
| --- | --- |
| `renown_birthdays` | One per merc, keyed by Steam id: the month and day, `show`, when it was set, crates opened, this year's boost |
| `renown_birthday_cake` | One slice per friend and birthday, keyed `to:year:from` |
| `renown_xp_grants` | XP a merc earned on the site (each slice +100 to them and +50 to the sender, a whole cake +500). It counts in their season and career level at once |
| `renown_reward_grants` | What the merc owns from a gift: a keepsake once (keyed `steamId:itemId`), or Australium bars (kind `"bars"`, the amount in `bars`) keyed by its source and year. The cosmetics locker and the bar balance read it |

### Game servers

The sync answer has a `birthday` object: `boostUntil` (Unix seconds, 0 for none), `week`, `grants` (`{ label, xp }`, XP from the site, given to one game server once) and `partyGifts` (names for chat).

The plugin (`renown/birthdays.inc`):

- Doubles XP from play and from paid contracts until `boostUntil`, shown as "from your Birthday Boost" in the XP line and "(2x XP, Birthday Boost)" on a contract's chat line. Daily duty double XP does the same for contracts, and one of the two counts. The Squad Banner, the 2x bank and the playlist bonus never touch a contract's XP. It is one more bonus on the raw credits, so it adds to the 2x bank and the playlist bonus instead of multiplying them.
- Adds each grant to its own XP count, with a chat line. The site has counted it already and stops adding it apart once this server reports it.
- Tells the whole server once per connection when a merc in their birthday week joins, with the link to send cake. Only for a merc who shows their birthday: `week` is false otherwise.
- Sets `tf_birthday 1` during Team Fortress's party and puts the old value back after. `renown_tf_birthday` picks the mode: -1 by the date (UTC), 0 never, 1 now.

Team Fortress's party gifts are struck when a game server syncs a merc who played a mission (any reported run) during the party, once a year.

### Admin

Config `birthdays` (Admin page, Birthdays): `enabled` (off stops the routes, crates, cake and boost; XP already earned still counts) and `tfParty` (`auto` by the date, `on`, `off`). The server config hands both to the game servers, with `tfPartyOn`.

## Site

- **Items > Gifts** (`/items#gifts`): the crate, the birthday form, the cake, friends' birthdays, the keepsake ladder and the TF2 party card.
- **Play**: a notice when your crate is ready or a friend has a birthday you have not sent cake to.
- **Public profile**: a balloon beside the name on a shown birthday week.
- Preview: `MOCK_BIRTHDAY=today|opened|soon|unset|closed bun tools/dev-mock-api.ts`, and `?party=tf-birthday` outside production for the TF2 party.
