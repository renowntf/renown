# Cosmetics and items: internal notes

Moved out of the player guide (docs.renown.tf) on 7 Dec 2026. Not built into the site.

## Rules

- **Earned, never bought with money.** Items made from Valve's TF2 art and sounds are only earned through play: contracts, waves, extraction hauls, stars and season levels. They are never sold for real money.
- **No combat power.** No item adds damage, health, upgrades or tokens. The few "useful" items save time or help the squad, never win the fight.
- **Seen everywhere.** A cosmetic shows on the profile card, leaderboards, the squad roster on the live board, the lobby queue and, where noted, inside the TF2 server.
- **Season items age.** When a season ends, its items stay with their owners and turn **Vintage** quality, so a Season 0 item can never be earned again.

## Currency: Australium bars

Renown has one currency: **Australium bars**, earned in play and never sold for money, spent in the Mann Co. Catalog and on spells and weapon imprints (`!spells`, `!armory`). A balance is one whole number, shown as the bar icon then the number (`BarAmount` on the site; `formatBars(n)` for text, "12 Australium bars"). What play pays is `BAR_EARNINGS` in game-data `cosmetics/bars.ts`.

Of the "Australium bars and catalog prices" tunables, the game reads three: `careerLevel`, `seasonLevel` and `chaosCrystal`. The others (waves, contracts, extraction, 5-star clears, every 10 season levels and `prices`) are constants on the server, on the site and in the player docs, so a save that changes one is refused by name (`apps/server/src/tunables-unread.ts`). An old value that is stored already goes along with other saves, and setting it back to the constant saves. To make one work, let the server and every page that shows it read the value in force, then take it off that list.

- **Stored:** the wallet in `renown_cosmetics` keeps the balance in `bars`. Every credit and spend is a row of the bar ledger, `renown_bar_ledger`, keyed by its source, so a replayed sync never pays twice.
- **API:** `GET /api/renown/cosmetics/me` answers the balance as `bars`. A catalog item sold for bars has the source `{ "kind": "bars", "bars": 18 }`. Reward grants, birthday gifts, daily duty and level rewards are stored as kind `"bars"` with the amount in `bars`.
- **Account history (#210):** `/account/history` for the merc and `/admin/players/history?player=<Steam ID>` for staff who may open Players (`GET /api/renown/account/history`, `GET /api/renown/admin/players/:steamId/history`) list every change of XP, bars, items and tokens, newest first. A change is kept in one place: bars and purchases are read from the bar ledger, grants, contracts, coins, ranks and badges from their own records, and what had no record goes in `renown_account_ledger`: XP from play (one line per session, what the site told the server to pay taken off), tokens found and used, and items earned or taken back. `renown_account_marks` holds the last report counted per game server and merc, so a replayed sync adds nothing, and the day the ledger started. Nothing older is filled in. XP and token lines expire after a year. The list of records is `apps/server/src/account-history/sources.ts`; trades (#202) join there as one more, at the end.
- **Migration (10 Dec 2026):** Renown used to count metal in Scrap, Reclaimed and Refined. Every balance, price and reward was carried over 1:1 from Scrap: N Scrap is now N bars (1 Reclaimed is 3 bars, 1 Refined is 9), so nothing rounded and nobody lost or gained. `migrateToBars` in `apps/server/src/bars-migration.ts` runs at server start before routes serve: it moves each wallet's `metalScrap` into `bars`, moves `renown_metal_ledger` into `renown_bar_ledger` (the old collection is dropped once every row is in the new one), rewrites stored kind `"metal"` and `scrap`/`metalScrap`/`meltedScrap` fields to `"bars"`/`bars`/`meltedBars`, and renames the tunable keys (`dailyDuty.punchScrap` to `punchBars`, `streakRewards.reclaimedDay` to `barsDay`, `streakRewards.refinedDay` to `bigBarsDay`, `levels.starScrap` to `starBars`, `levels.weaponTopScrap` to `weaponTopBars`). It is safe to run again. `tools/migrate-bars.ts --dry-run` prints the counts and totals without writing.
- **Payback (28 Dec 2026, #350):** four Australium purchases (Grenade Launcher, Minigun, Stickybomb Launcher, Wrench; 135 bars each, 540 in all) are paid back once, because the Store did not say well enough that only the Upgradeable copy turns gold. `payBackAustraliums` in `apps/server/src/australium-payback.ts` runs at server start, keyed `refund:buy:<item>` next to the purchase in the ledger. The mercs keep the gold style. It logs counts and the buyers' total balance before and after, no names.

Bars buy from the **Mann Co. Catalog** in the Store. Everything you can buy is in the Store, in its own section: **Taunts** and **Cosmetics** (bars), **Weapon spells** (bars too; with web purchases off they show their price and `Buy in game: !armory`), and **Mann Co.** (the pass and the money shelf, only while something is on sale). The section is the address's hash (`/mann-co#taunts`, `/mann-co#cosmetics-hat`). The class, the order and the page of a shelf are in the address too (`/mann-co?class=medic&sort=low&page=2#hat`), so a link shows the same shelf; without them the last class and order used in this browser come back. The cart holds 40 items and says when it is full. It belongs to one merc: while the site does not know yet who is signed in, the cart waits, and it offers Try again if it did not open. An order that is still paying goes on when the cart is closed, and a message says what was not sold. The **Locker** (a page of the Loadout) holds what you have: your items and the ones earned in play, to wear. It sells nothing: each kind ends with a tile for the items of that kind still in the Store, and the Store's item detail has Open in Locker for what you own. Rare items (unusual effects, Strange ranks) are never in the catalog: they are earned directly. Killstreak sheens and Australium weapons are both: on the shelf for bars, and paid by play too (see Weapon looks).

## One currency (#178)

Until December 2026 spells and weapon imprints cost a second currency (Spell Shards) that the game server kept in a client cookie. Now everything costs bars.

- **Rate:** 5 old shards = 1 bar (`SHARDS_PER_BAR`, `shardsToBars` in game-data `cosmetics/bars.ts`).
- **Conversion:** once per player, on their next join of a game server. Each game server kept its own balance, so the plugin sends its own with the player config request and the API (`apps/server/src/shard-conversion.ts`) adds what the other game servers on the allow-list last synced, then credits a fifth of the sum, rounded up. It is recorded on the wallet as `shardConversion` and in the bar ledger as `<steamId>:shard-conversion`, so it never runs twice. Both records keep the old balance per game server (`servers`), and a player with no old balance gets no record, so a later server's balance still counts. The player gets a site notification of kind `item_received` titled "Australium bars".
- **Why 5:** at mid-game pace (about 8,000 XP an hour, so about 5 career and 5 season levels) the old currency came in at about 75 an hour (5 per career level, 10 per season level), while bars came in at about 15 an hour (waves, 5-star clears, contracts). Dividing every old earning and every old price by 5 keeps a spell the same play time.
- **New earnings** (`BAR_EARNINGS`, `LEVEL_DEFAULTS`): career level 1 bar, season level 2, Cursed crystal 2, class milestones 5/10/20 (levels 10, 25, 50), prestige 10, season star 3 (was 1 bar and 10 shards).
- **Found in a match (#270):** gold bar 1, bundle 3. The API holds the caps (`BAR_DROP_CAPS`: 3 a pickup, 4 a match, 10 a UTC day; `apps/server/src/bar-drops.ts`, collection `renown_bar_drops`). The plugin sets the rates (`renown_bar_drops*` cvars, `bar_drops.inc`) and drops bars only when the player config answers `barDrops: true`, so deploy the API first.
- **New prices** (`costBars` in game-data `spells.ts`, the same for the spell in `!spells` and the imprint in `!armory`): Fireball 8, Bats 9, Healing Aura 11, Teleport 12, Meteor Shower 13, Invisibility 14, Plague 15, Skeleton Horde 17, Golden finish 24.
- **Web:** the wallet (`GET /api/renown/cosmetics/me`) is the only balance; the profile has no shard balance. `POST /api/renown/spell-shop/purchase` spends wallet bars (202 with `bars`, 409 when short or owned, 503 while web purchases are off). The site's old 3D crystal (`currency-3d/shard-model.ts`, `shard-stage.ts`) is kept in code but nothing draws it, and `spell-shard.webp` is shown nowhere.

## Item qualities

Every item carries a TF2 quality. The quality colours the item's name everywhere it appears.

| Quality | Colour | How an item gets it |
| --- | --- | --- |
| Unique | `#FFD700` | Bought from the catalog |
| Vintage | `#476291` | A season item after its season ends |
| Genuine | `#4D7455` | Event rewards (holidays, launch week) |
| Strange | `#CF6A32` | Counts a stat and ranks up while you play |
| Haunted | `#38F3AB` | Scream Fortress rewards |
| Collector's | `#AA0000` | A finished chapter of the Collector's Book. Finishing every season contract fills the Medals chapter |
| Unusual | `#8650AC` | Carries an animated effect |

## Titles

**Medal titles** come with each season medal: Tank Buster, Giant Slayer, Field Medic, Nest Breaker and the rest.

**Feat titles** are one-offs: Extraction Specialist (10 extractions), Mission Control (pass), Five-Star General (every mission at 5 stars), Founding Merc (played in Season 0).

**Shop titles** (#282) are twelve fixed titles for 9 or 18 bars, in game-data `cosmetics/titles-sold.ts`. They are plain catalog items of kind `title`, so the buy and equip routes and the title slot are the same as for an earned one.

**The custom title** (#282) is `title-custom`, 27 bars, in game-data `cosmetics/titles-custom.ts`. The merc writes the words in the Loadout, up to 24 letters, and may change them any time for free. `PUT /api/renown/cosmetics/title-text { text }` checks and keeps them in the wallet (`titleText`) and puts the title on; every public look then carries `titleText` beside `title`, and the plugin shows it over the head and in chat. The shape rules are shared with the form (`customTitleProblem`). The word lists are the API's `custom-title.ts`: the chat's blocklist, more rude words, words that read like staff, and names of catalog titles. They are read again on every answer, so a word added there also takes a worn title down. A merc who is muted in chat cannot write one, and a mute clears the kept words. A trade moves the item and not the words.

## Avatar hats

**Your avatar wears the hat you equip.** It shows on the site only: the plugin does not put a hat on the merc in the server. On the profile page your picture can be your merc in 3D, in your pose, wearing that hat in its paint (see Models, poses and animated avatars). Everywhere else a player shows (leaderboards, squad lists, chat), the hat sits on their Steam picture. With nothing equipped, the avatar is the Steam picture in your Casual badge frame.

Hats are the real TF2 models, taken from the game files with the same pipeline as the 3D loadout, so the hat on your avatar matches the in-game hat exactly.

Not built: the same hat on your merc in the server, with its paint and unusual particle. The API already answers it in TF2's numbers (`inGame` in `GET /api/renown/cosmetics/player/:steamId`), and no plugin reads it. Until one does, no text may say a hat or an unusual effect is worn in the server.

| Class | Hats (18 bars each) |
| --- | --- |
| Scout | Bonk Helm, Batter's Helmet, Baseball Bill's Sports Shine |
| Soldier | Killer's Kabuto, Tyrant's Helm, Stainless Pot |
| Pyro | Pyro's Beanie, Brigade Helm, Respectless Rubber Glove |
| Demoman | Glengarry Bonnet, Scotsman's Stove Pipe, Tippler's Tricorne |
| Heavy | Officer's Ushanka, Football Helmet, Tough Guy's Toque |
| Engineer | Mining Light, Texas Ten Gallon, Engineer's Cap |
| Medic | Prussian Pickelhaube, Vintage Tyrolean, Otolaryngologist's Mirror |
| Sniper | Trophy Belt, Professional's Panama, Master's Yellow Belt |
| Spy | Fancy Fedora, Backbiter's Billycock, Familiar Fez |
| All classes (27 bars) | Team Captain, Towering Pillar of Hats, Mann Co. Cap, Hat With No Name |

Rules: only Valve's own hats, never promotional or crossover items. Paint cans also paint a paintable hat. The list grows each season.

## Avatar frames

A ring around the avatar.

- **Casual badge shell:** your season grade's badge, free, changes as you level.
- **Hazard stripe:** yellow and black, 18 bars.
- **Mann Co. stamp:** a perforated postage-stamp edge, 18 bars.
- **Blueprint:** BLU engineering paper, 18 bars.
- **RED dossier:** a red folder tab, 18 bars.
- **Australium:** gold, earned with the Season finisher medal.
- **Merasmus' ring:** a green arcane circle, Haunted, earned in Scream Fortress.

## Avatar backgrounds

A plate behind your framed avatar, like a custom background for your picture. It peeks out around the frame, so it shows with a Steam picture too, and its pattern fills the picture behind a class portrait. It is one slot (`backdrop`) and shows everywhere the avatar does: lists, the party bar, squad lineups and profile cards. Renown draws every one in CSS in TF2's colours, so no Valve art is used.

| Background | What it is | Source |
| --- | --- | --- |
| Gravel Pit | Plain grey gravel | Free |
| RED Rays | A red burst that turns slowly on your card | 9 bars |
| BLU Rays | The same burst in BLU | 9 bars |
| Blueprint | A sheet of BLU engineering paper | 18 bars |
| Supply Crate | The side of a Mann Co. supply crate | 18 bars |
| Wrapping Paper | Smissmas paper, Genuine | Smissmas event |
| Ectoplasm | A glowing green blob that drifts, Haunted | Scream Fortress |
| Australium | A gold diamond with a moving shine, Strange | Tour of Duty coin, Australium tier |

In an API answer the look is the item's `effect` - `gravel`, `red-rays`, `blu-rays`, `blueprint`, `crate`, `wrapping-paper`, `ectoplasm` or `australium`. A new background is one CSS block in `styles/cosmetics/backdrops.css` and one id in `BACKDROP_IDS`.

## Unusual effects

An unusual effect belongs to a hat, as in TF2: it plays behind the hat on your avatar, on the site only. It is drawn in the browser to match TF2's own particle. They are never sold: each one comes from a hard feat, so seeing one means something.

MvM has its own robot-themed effects in TF2, and they fit Renown best: the robot holo glows (green, orange), the binary orbits, radioactive and time warp. Titan's particle list already names them (`unusual_robot_holo_glow_green`, `unusual_robot_orbit_binary`, `unusual_robot_radioactive`, `unusual_robot_time_warp` and their variants). They become the top tier, earned from Elite Ops.

| Effect | Earned by |
| --- | --- |
| Burning Flames | Clear an Elite Ops mission at 5 stars |
| Scorching Flames | Finish every Elite Ops contract in a season |
| Circling TF Logo | Reach season level 100 |
| Sunbeams | Bank 10 extraction hauls at 100% |
| Green Energy | Destroy 100 Sentry Busters (career) |
| Purple Energy | Reach career level 150 |
| Nuts n' Bolts | Destroy 500 robot buildings |
| Orbiting Planets | Clear every stock map once |
| Haunted Ghosts | Scream Fortress top contract |
| Stormy Storm | Win a wave with your whole squad down but you |
| Smoking | Top the damage board in a full 10-merc run |
| Massed Flies | Get revived 100 times |

## Profile effects

A full-card animation that plays when someone opens your profile, like Discord's profile effects.

| Effect | What it does | Source |
| --- | --- | --- |
| Robot Invasion | Robot silhouettes march across the card | 27 bars |
| Money Rain | MvM credit bundles fall and bounce | 27 bars |
| Mann Co. Stamp | A big APPROVED stamp slams down | 18 bars |
| Upgrade Station | Blue upgrade sparks rise from the bottom | 27 bars |
| Tank Wreck | A tank rolls through and explodes | Tank Buster medal |
| Smissmas Snow | Snow and drifting presents | Winter event |
| Scream Fortress Fog | Low fog with ghosts | Halloween event |
| Australium Rain | Gold bars fall | Season finisher medal |

## Nameplates

A strip behind your name in squad lists, leaderboards and the lobby queue.

Hazard stripe, Mann Co. paper, Blueprint, RED dossier, Gravel pit, Saxxy gold (earned: top 10 of a season leaderboard), Strange counter (shows your chosen counter, see below). 9 to 27 bars each.

## Banners

The header image of your profile card. The existing pass banners (Foundry Route, Invasion Route) plus a painted postcard for every stock map: 18 bars each, or free for the map you have cleared most.

## Lobby backgrounds and loading screens

Two slots of the site itself, `lobby` and `loading` (#357).

- **On sale:** ten of TF2's main menu backgrounds, 18 bars each, as the map postcards (one full picture on one place). The rows are game-data `cosmetics/backgrounds.ts`; an id is the key of the same picture in the site's `lobby/lobby-art.ts`, and `lobby-art.test.ts` holds the two together. Buying is the Catalog's own buy.
- **Never sold:** the standard issue and the map views, in game-data `lobby-backgrounds.ts`. They are no Catalog items. The equip route takes their keys, and reads the merc's cleared missions for a map view (`cosmetics-map-views.ts`).
- **The default:** the live 3D map of the mission, and TF2's main menu on the loading screen, are the empty slot. Their keys are never saved.
- **On the site:** `lobby/use-account-look.ts` tells the look store what the account has equipped; the browser keeps a copy, so the next visit draws it at once. A choice made in the browser before the account kept it is moved up once, when the account's slot is empty. Signed out, or without Steam, the browser alone keeps it.

## Medal shelf

Pin 3 of your season medals to your profile card. Free, always.

## Strange counters

TF2's Strange Parts, on your profile. Each counter you buy adds one live stat to your card and nameplate.

Tanks Destroyed, Giants Destroyed, Sentry Busters Destroyed, Robots Headshot, Backstabs, Healing Done, Revives, Credits Collected, Extractions, Waves Cleared. 9 bars each, up to 3 on display.

## Sound items

- **Noisemakers:** meant as a sound that plays for your squad when you join the lobby queue and when you connect to the server. Black Cat, Gremlin, Werewolf, Witch, Banshee, Crazy Laugh, Stabby, Bell, Gong, Koto, Fireworks. 9 bars each. Not built: none has a sound, so none is sold or traded (`silentNoisemaker` in game-data `cosmetics/types.ts`). Who owns one keeps it, and the season pass still gives them. A catalog item that gets its `sound` can be bought and traded again; set `sold: true` for its shelf in the site's `shelves.ts` in the same change, and give the texts back their promise only when the sound plays.
- **Voice line stickers:** quick reactions in the lobby and squad chat, using the class voice lines already on the site: "Thanks!", "Nice shot!", "Medic!", "Incoming!", "Battle cry". Free set of 3, more for 3 bars each.

## Models, poses and animated avatars

Your avatar is built from three items: a **model**, a **pose**, and your **hat** with its effect. All three come straight from TF2's game files through the same pipeline as the 3D loadout, so they are the real models and the real animations, not drawings.

You choose your merc under Pictures in the Loadout. The nine mercs are free Catalog items of kind `avatar` (`avatar-<class>`, game-data `cosmetics/avatars.ts`) in a slot of the same name, equipped and answered to visitors like every other slot. An empty slot is the Steam picture, the default.

**Where it shows.** The public profile's card and the card in the Loadout stand him in 3D, head and shoulders, over the Steam picture (`livePicture` on `ProfileCard`, `merc-picture.tsx`, drawn by the same `MercStage` as the Loadout with `bust`). A page sets `livePicture` on one card at most. The Steam picture shows until he stands.

- **What he wears:** the player's TF2 loadout for that class, with the Catalog hat in its paint in place of the TF2 hats when it fits the class. The Catalog hats' TF2 numbers are in game-data `tf-hats.ts`, which the game server's look uses too.
- **Pose:** the one they wear, moving only when they own its animated upgrade. Without a pose he stands still with his weapon.
- **Unusual effect:** the Catalog effect is drawn around the picture, as on a Steam picture. Without one, the effect of a TF2 Unusual hat plays on the hat itself.
- **Still or not at all:** with reduced motion he holds still. Low performance mode never loads three.js, so the Steam picture stays there, as it does without WebGL or when his model does not download. That mode is on by itself for a visitor with reduced motion, until they turn it off.
- **Small places** (leaderboards, squad lists, party bar, chat) keep the Steam picture. A still of him needs the full model of every merc in the list, or a renderer on the server, and Renown has neither.

### Models

Built today: your mercenary. The rest of this table is design.

| Model | What it is | How you get it |
| --- | --- | --- |
| Your mercenary | Any of the nine classes | Free |
| Robot merc | The MvM robot version of each class | 27 bars each |
| Giant robot | The giant version, twice the size on the card | 54 bars each |
| Mann Co. worker bot | The little robot from the robot factory | 18 bars |
| Sentry Buster | Walks, beeps, and blows up when you click it | Earned: Buster control medal |
| Tank | The MvM tank, tracks turning | Earned: Tank buster medal |

A hat goes on any model that has a head. The Sentry Buster and the Tank wear their effect without a hat.

### Poses

A pose is one moment of a real TF2 animation, frozen at its best frame. Your merc stands in it on the 3D stages: in the lobby, on the end screen and on your public profile. A taunt plays over the pose and ends back in it. The weapon is put away unless TF2 keeps it in hand in that animation. Your own Loadout page shows the merc holding the weapon instead, because that page is about the weapon. The Loadout and the Store preview every pose on every class.

Where each pose stops and which part of the clip an animated one plays is in `apps/web/src/components/squad/poses.ts`.

| Pose | From | Price |
| --- | --- | --- |
| Loadout idle | Each class's own loadout-screen stance | Free |
| Victory | Each class's weapon taunt (one per class and weapon slot) | 18 bars each |
| Schadenfreude | The all-class laugh | 18 bars |
| High Five | The all-class high five | 18 bars |
| Rock, Paper, Scissors | The winning throw | 27 bars |
| Flippin' Awesome | Mid-flip | 27 bars |
| Square Dance | Mid-step | 27 bars |

Robot models use the same poses, so a Robot Soldier can laugh too.

### Animated avatars

Any pose you own can be upgraded to play as a loop: the laugh actually laughs, the square dance dances. The upgrade costs as much again as the pose (an 18-bar pose becomes animated for 18 more). The loadout idle is animated for free from season level 50. The upgrade has no slot: whoever owns it is seen moving whenever they wear the pose, also on their profile picture. Public looks answer the upgrade's id in the pose slot (`publicLook` in game-data), so a stage needs no list of what a merc owns. It is bought under "Make it move" on the pose, in the Loadout and in the Store. With reduced motion or low performance mode the pose is held still.

### Taunts

A taunt is a real TF2 taunt animation your merc plays in the lobby and on the end screen. Press G (or the Taunt button) for the taunt bar, then 1 to 8, like TF2's own taunt menu.

- **Free:** each class's own weapon taunt.
- **Bought or earned:** every other taunt is a Catalog item of kind `taunt`. Prices: 27 bars for a one-class taunt, 36 for an all-class one, 45 for a partner taunt. A taunt that was first sold as a pose (Schadenfreude) also belongs to whoever owns that pose.
- **From TF2:** a taunt in your TF2 backpack is yours here too, without buying it, while Steam shows your backpack (`taunts` on the Steam copy, read with the loadout).
- **Buying:** in the Store's Taunts section, each with TF2's own backpack icon (`public/assets/renown/taunt-icons`, made by `tools/taunt-icons.py` from `tools/taunt-icons.json`; the Director's Vision has no icon in TF2's files and shows the Renown rosette). A class filter narrows the shelf to what one class can play.
- **The taunt panel:** the bar's "Get more taunts" button opens it beside your merc. Picking a taunt plays it on your merc at once, owned or not, so you can try before you buy. A taunt you do not own shows its price and a Buy in the Store button. The Store's Try it on opens the lobby with the panel up (`/?taunts`).
- **The bar:** 8 slots. A taunt you get takes the first empty slot. In the taunt panel you move it to any slot or take it off.

For the API: the site sells the taunts it has an animation for (the list in `apps/web/src/components/lobby/taunts.ts`). It matches a Catalog item to a taunt by id (`taunt-schadenfreude`, `taunt-conga`) and reads only the id and the source from the catalog. Buying is the same `POST /cosmetics/buy`. The items and their TF2 item numbers are in `packages/game-data/src/cosmetics/taunts.ts`. `GET /cosmetics/me` answers `steamTaunts` and `tauntBar`; `PUT /cosmetics/taunts` keeps the bar and the victory pose; `GET /cosmetics/victory?ids=` answers what a squad plays on a won end screen.

In a party, `POST /party/taunt` passes your taunt on to the others (event `party.taunt`). A partner taunt can be joined for 10 seconds, and both mercs then start it together; as in TF2, only the one who started it needs to own it.

**Partner taunts that touch** (`touch` in game-data: High Five, Fist Bump, Flippin' Awesome, Rock, Paper, Scissors, Skullcracker, Bear Hug, Neck Snap) take one partner. Both mercs step out in front of the row, face each other and start on the same tick (`squad/lineup-stage-pairs.ts`). When one leaves the party, changes class or starts another taunt, both walk back to their places. When nobody joins, the opening move plays once and ends.

The stage can play a starter's half and a joiner's half, but no taunt has those files yet, so both mercs play the opening move. A taunt gets its halves with `halves: { apart }` in `taunts.ts` (the distance in columns) and two files for each of its classes, beside the opening move: `<id>-starter.glb` and `<id>-joiner.glb`, one animation and no model, both starting at the same moment. `taunts.test.ts` fails while one is missing.

**Taunts with a prop** (the Engineer's banjo, the Soldier's gravestone) have `prop: true` in `taunts.ts` and a model for each of their classes beside the animation: `<id>-prop.glb`, meshes on bones named as the class model's (`prop_bone`, `weapon_bone` and the like) and no animation. The taunt's own animation moves those bones, so the prop goes with it (`squad/lineup-stage-prop.ts`). It is loaded with the taunt, for each play, and freed when the taunt ends.

Not built: the files of those halves, the different endings of Rock, Paper, Scissors, props with an animation of their own (a car, a tank), and taunts in the game server.

### Rules

- Bought with bars earned from play, never with money, like everything here.
- Only Valve's own models and animations from TF2's files, never models from promotional or crossover items.
- Models, poses and their clips load only where a 3D merc stands, never with a list.

## Weapon looks

Two looks go on a merc's weapons in the server. Both are TF2's own effects, so they follow the money rule: bought with bars or paid by play, never sold for real money. Neither changes what a weapon does. The data is in game-data `cosmetics/weapons.ts`.

The Locker's **Killstreak sheens** tab. One sheen is worn at a time (the `sheen` slot) and shows on every weapon the merc carries, as a Specialized Killstreak: the weapon glints in the sheen colour as the streak grows. A merc can also put an owned sheen on one weapon alone, which wins there: the Loadout's weapon tiles have the picker (`loadout-sheen-picker.tsx`), and the rules are in game-data `weapon-sheens.ts`.

## In the server

These follow you into TF2, through the game plugin.

- **Name colour and title** in in-game chat.
- **Title** over the merc's head (plugin `renown/title_text.inc`, see below).
- **Killstreak sheen** on every weapon, and **Australium weapons** in gold (plugin `renown/weapon_looks.inc`, see below).
- **Trails and auras** from the pass (already in the game through Trails Chroma).
- **Noisemaker** on connect (not built).

How the title over the head works:

- Every worn title shows, earned or bought, in its quality colour. The text is a `point_worldtext`, made and placed by the same code as the names over charged robots (`world_text.inc`).
- One entity for each merc with a title. It is removed on death, team change, cloak, disguise and disconnect, and when the plugin unloads. The timer (every 0.25 seconds) makes it again. No new one is made with `renown_robot_labels_reserve` free edicts or fewer.
- A SetTransmit hook decides who gets it: not the wearer, not somebody who spectates through the wearer's eyes, not closer than 64 units or farther than the range. It also asks for cloak and disguise on every update.
- `SetRenownOverheadText(client, text, hex)` shows other words instead of the title until the merc leaves (`""` ends it), for features such as daily honours (#203).
- Log line, once for each title of a merc, when TF2 first sends it to another player: `Renown title text: "Hired Gun" over <name> is shown to other players (3 title texts, 912 of 2048 edicts)`. A merc alone on a server gives no line.

| ConVar | Default | What it does |
| --- | --- | --- |
| `renown_title_text` | 1 | 0 turns the titles over heads off |
| `renown_title_text_size` | 7.5 | Text size at normal player size |
| `renown_title_text_gap` | 6 | Units between the head and the text |
| `renown_title_text_range` | 2500 | Players farther away do not get the text |

How the weapon looks work:

- The merc's look answer (`GET /api/renown/cosmetics/player/:steamId`) carries `weapons` - `{ "killstreak": 2, "sheen": 4, "australium": [205, 424] }`, the sheen's number and the item definitions that turn gold. The plugin reads it with the title and name colour: on join, on every sync tick (2 minutes), and when the merc spawns or resupplies, at most every 15 seconds. The answer dresses the weapons they hold, so a pick made on the site shows from the next spawn.
- An Australium weapon has no slot. Every owned one is worn until the merc takes it off: the wallet keeps the ones taken off in `weaponsOff` (none stored means all on), and `weapons.australium` leaves them out. `PUT /api/renown/cosmetics/weapon` with `{ "itemId": "australium-black-box", "worn": false }` changes one; it refuses a weapon the merc does not own (403), and asking twice is safe. A weapon that comes in through a trade starts switched on, also when the merc had it before and took it off. The site has the switch on the Loadout's weapon tiles (`loadout-finishes.tsx`) and on the Australiums shelf.
- A sheen on one weapon: `PUT /api/renown/cosmetics/weapon-sheen` with `{ "weapon": "scattergun", "itemId": "sheen-mean-green" }` (`null` lets the weapon follow the slot again). It refuses a sheen the merc does not own (403) and a weapon they do not have (409); asking twice is safe. The wallet keeps the picks in `weaponSheens`, by weapon id. The look answer lists them as `weapons.sheens`, each `{ "items": [13, 200], "killstreak": 2, "sheen": 4 }`. The public loadout answer marks the items as `renownSheen`, so the merc in 3D holds the weapon with its sheen (`lib/tf-stage-renown/held-sheen.ts`). An item with its own killstreak kit is never covered.
- On every resupply the plugin sets TF2's own attributes with tf2attributes: `killstreak tier` and `killstreak idleeffect` for the sheen, `is australium item` and `item style override` for gold. A weapon is never swapped for another item, so MvM upgrades are kept.
- Only the items TF2 can draw gold turn gold (the nineteen, and the plain and Festive SMG; `sm_renown_test_weaponlooks` prints which copy of each does); anything else in the answer is dropped. A killstreak kit or Australium on the merc's own TF2 item is left as it is. A war-painted weapon keeps its paint (attribute 834, #1005): it has the item number of the Upgradeable copy, so the plugin looks for the paint itself.
- A Renown look is never reported as the merc's own TF2 item (the loadout report, `tf_loadout.inc`, skips it).
- Robots and other bots wear nothing. `renown_weapon_looks 0` turns it off. Without tf2attributes nothing is set.

## Useful items

None of these touch combat.

| Item | What it does | Price |
| --- | --- | --- |
| Name Tag | Set the display name shown on Renown | 18 bars |
| Description Tag | A one-line bio on your profile card | 9 bars |
| Contract Reroll | Swap one open daily contract for another | 3 bars |
| Squad Banner | Plants a banner in the lobby: the whole squad earns +10% bars for one run | 9 bars |
| Gift Wrap | Send one owned catalog item to a squadmate | 6 bars |
| Paint Remover | Return a hat or name to its normal colour | free |

## Where it is shown

| Place | Shows |
| --- | --- |
| Profile card | Avatar (your merc in 3D on the public profile and in the Loadout), hat, frame, avatar background, unusual effect, profile effect, banner, name colour, title, medal shelf, counters, bio |
| Leaderboards and Stats | Nameplate, name colour, title, small avatar with hat, frame and avatar background |
| Live board squad | Nameplate, name colour, title |
| Lobby queue | Avatar with hat, avatar background and effect |
| In-game chat | Name colour, title |
| In the server | Title over the head, killstreak sheen on every weapon, worn Australium weapons in gold |

## How looks are loaded

Renown keeps every look itself. Nothing here is read from a player's Steam inventory, so there is no Steam call to repeat: Steam is asked only for a name and picture at sign-in and for the friends list.

- **Your own cosmetics:** read once when a page opens and then changed in place by every buy, equip and weapon switch. Your row in a list or the party bar changes with the Locker at once. Coming back to the tab reads them again (at most once in 30 seconds), and so does opening the Store's cart, so bars earned in a match show without a refresh. Signing out forgets them.
- **A refused buy:** the cart, the Locker and the pose upgrade show the API's own reason (its `error` on a 4xx or a 503). Without one they only say that Mann Co. could not complete the order.
- **Other mercs:** one request for all the mercs on a page (up to 100 ids). Each look is kept in the browser for 7 days (the newest 300). A kept look draws at once and is asked for again only when it is older than 5 minutes. When the API is down the kept look stays on screen.
- **In the server:** the plugin reads a merc's look when they join, on every sync tick, and at a spawn or resupply at most every 15 seconds (see In the server).

## Not built yet

This page is the design. Today the site has the pass items (titles, badges, banners, emotes, trails, auras, sheens) and medals. To ship the rest:

1. **Server:** bar balance and earnings, owned items, equipped slots, and catalog purchases, all stored by the API.
2. **Site:** profile card, catalog on the Store page, cosmetics on leaderboards, live board and lobby.
3. **Plugin:** chat name colour and title, noisemaker on connect.
4. **Art:** hats and poses rendered from the game files; unusual and profile effects drawn for the web.
