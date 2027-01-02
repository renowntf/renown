# Renown TF2 visual assets

The web menu keeps the TF2 visual language without making the UI depend on a
live wiki request. The local files in maps/ are 1920×1080 in-map views from
the official TF2 Wiki and are used as matchmaking-style hero art with a
left-to-right fade.

The tf2/ files are the local copies of the TF2 menu backgrounds, seasonal
character art, Casual progression badges, XP reference art, Australium bar,
class/slot token icons, the official MvM Credits image used for XP, and
spellbook and Duck Journal art used by the portal. The `TF2 Build` font is used
for menu headings, `TF2 Secondary` for body copy, and `TF2 Professor` for the
seasonal handwritten accent.

tf2/australium-bar.webp is the Australium bar, Renown's one currency, cut
down to 192 px wide from the same Australium Bar Model render as
australium-bar.png (components/tf-backpack-art.tsx: TfBar, BarAmount).

The tf2/paint/ files are TF2's own backpack icons, taken from the game's
tf2_textures archive and saved as WebP (components/tf-backpack-art.tsx).
paint/can.webp is the paint can (backpack/player/items/crafting/paintcan) and can-paint.webp
its paint layer (paintcan_paintcolor), which the site tints in each paint's
colour as the game's backpack does. paint/team.webp is Team Spirit's pair of
cans (teampaint), with team-red and team-blu the two drips the site tints
(teampaint_red_mask, teampaint_blu_mask). The two layers of each can share one
canvas, so they must be replaced together.

The renown/items/ files are Renown's own item icons, painted for this project
in the TF2 backpack style: one per spell, the gold finish, the season ticket, a
stack of bars (bars-vault, an achievement emblem) and one per cosmetic kind
(trail, banner, aura, sheen, title, emote). spell-shard.webp is the icon of the
old second currency, kept on disk but shown nowhere since Renown has one
currency, Australium bars (#178). The token-*.webp
files there are the TF2 class and slot tokens recoloured per Renown tier
(Freelance, Mercenary, Commando, Elite).

The tf2/art/ files are Valve's own pictures from the TF2 Wiki, in place of
generated paintings: gray-horde.webp is the robot army from the Mann vs.
Machine update page (Day 1, "The Gray Horde Approaches"), coal-town-night.webp
an in-map view of Coal Town, red-teleporter.webp the RED Teleporter's render
on a plain sheet. The lobby and loading backgrounds in tf2/menu/ are TF2's
main menu backgrounds, one per update, from the same wiki.

renown/robots/renders/ holds cut-out stills of the game's own robot models in
renown/robots/models/ (heavy, heavy_giant from heavy_boss, sentry_buster,
tank), lit like the robot dossier's stage (merc-stage-look.ts). Use these
wherever a robot is shown as a picture, not the main menu character art. The
Tank's treads are a separate game model, so its render has none.

tf2/mannup/ holds the art of TF2's Mann Up victory screen, taken from the
game's tf2_textures archive and saved as WebP for the end screen's loot
(run-debrief-mannup.tsx): crate-1 to crate-5 are the dynamite prize crates
(backpack/player/items/crafting/prize_crate_1 to 5), ticket and ticket-ripped
the Tour of Duty ticket (backpack/crafting/mvm_ticket_large and
mvm_ticket_ripped_large), surplus and surplus-ripped the Squad Surplus
voucher (mvm_squad_surplus_large and mvm_squad_surplus_ripped_large),
vignette the loot panel's vignette (hud/mvm_lootpanel_vignette), godray the
god rays (vgui/replay/mainmenu_godray), and pow-*.webp the comic words the
crates burst with (effects/mvm_pow_*). The bursts themselves are drawn on a
canvas after the game's particle systems in particles/mvm.pcf (mannup-fx.ts).

tf2/canteens/ holds the backpack icons of TF2's Power Up Canteen, one per kind,
from the official TF2 Wiki, cut down to 128 px WebP for the run report and the
stats (components/portal/canteens.tsx): uber, crits, ammo, recall (the
teleport to base) and building (the building upgrade).

art/field-map.webp is Renown’s own painting of the Badlands seen from above,
2400×1680, under the field map on the Play screen. The site positions, river
trace and rail lines in field-map.tsx are laid out on this exact painting, so
a new painting needs new positions.

The sounds/ files are Team Fortress 2's own sounds, taken from the game's
tf2_sound_misc archive and cut down for the web (short clicks as WAV, the rest
as MP3, 57 files, about 1.4 MB). File name, then the game file it came from:

- hover, click, release: ui/buttonrollover, buttonclick, buttonclickrelease
- tab: ui/cyoa_switch. panel-open, panel-close: ui/panel_open, panel_close
- notify, error, locked: ui/notification_alert, trade_failure, cyoa_node_locked
- item-hover: ui/item_info_mouseover. item-pick, item-drop: ui/item_default_*
- item-medal, item-paper, item-bottle, item-token, item-weapon:
  ui/item_medal_pickup, item_paper_pickup, item_bottle_pickup,
  item_metal_tiny_pickup, item_metal_weapon_pickup
- cart: ui/item_store_add_to_cart. bought: mvm/mvm_bought_upgrade
- folder-open, folder-close: ui/quest_folder_open, quest_folder_close
- map-open, node, expand, collapse: ui/cyoa_map_open, cyoa_node_activate,
  cyoa_objective_panel_expand, cyoa_objective_panel_collapse
- map-close: ui/cyoa_map_close (the ConTracker powering down)
- ping-available, ping-progress, node-absent: ui/cyoa_ping_available,
  cyoa_ping_in_progress, cyoa_node_absent (the ConTracker map's hover pings
  and its click on empty map)
- queue, join, medal, xp, level-up: ui/mm_queue, mm_join, mm_medal_click,
  mm_xp_chime, mm_level_one_achieved
- pass-buy: ui/quest_operation_pass_buy
- quack, quack-2, quack-3: ambient/bumper_car_quack1, 2 and 3
- class-scout to class-spy: music/class_menu_01 to class_menu_09
- mvm-smash, mvm-smash-rare, mvm-smash-ultra: ui/itemcrate_smash_common,
  itemcrate_smash_mid, itemcrate_smash_ultrarare_fireworks (the Mann Up loot
  screen's crates, 128 kbps MP3)

sound.ts sets how loud each one plays; sound-board.tsx says which control
plays which.

The music/ files are TF2's menu music from the same archive, levelled to one
loudness (-20 LUFS) and encoded as 96 kbps MP3 (47 files, about 61 MB; only
the track playing is downloaded). File name, then the game file:

- menu-01 to menu-29: ui/gamestartup1 to gamestartup29
- menu-saxxy, menu-soldier: ui/holiday/gamestartup_saxxy, gamestartup_soldier
- menu-upgrade: items/tf_music_upgrade_machine
- halloween-haunted, halloween-misfortune: ui/holiday/gamestartup_halloween,
  gamestartup_halloween1
- halloween-bump, halloween-carousel: music/bump_in_the_night,
  carousel_of_curses
- summer-mannrobics: music/mannrobics. winter-cossack: music/cossack_sandvich
- contracker-drunken-pipe-bomb, -faster-than-a-speeding-bullet,
  -intruder-alert, -medic, -more-gun, -more-gun-2, -playing-with-danger,
  -right-behind-you, -team-fortress-2: ui/cyoa_music<name>_tv (the
  ConTracker's radio, the game's CYOA.MenuMusic, played while its screen is
  on)

music-tracks.ts names them and says which play in which season.

Sources:

- [Official TF2 Wiki map images](https://wiki.teamfortress.com/wiki/Category:Screenshot_images)
- [Coal Town base](https://wiki.teamfortress.com/wiki/File:Coal_Town_base.png)
- [Decoy base](https://wiki.teamfortress.com/wiki/File:Decoy_base.png)
- [Mannworks base](https://wiki.teamfortress.com/wiki/File:Mannworks_base.png)
- [Bigrock base](https://wiki.teamfortress.com/wiki/File:Bigrock_base.png)
- [Mannhattan base](https://wiki.teamfortress.com/wiki/File:Mannhattan_base.png)
- [Rottenburg base](https://wiki.teamfortress.com/wiki/File:Rottenburg_base.png)
- [Ghost Town screenshot](https://wiki.teamfortress.com/wiki/File:Mvm_ghost_town8.png)
- [Badlands screenshot](https://wiki.teamfortress.com/wiki/File:Badlands1.png)
- [Mann vs. Machine update page, Day 1](https://wiki.teamfortress.com/wiki/File:MvM_update_page_Day_1.jpg)
- [Coal Town at night](https://wiki.teamfortress.com/wiki/File:Mvm_coaltown_event.png)
- [RED Teleporter](https://wiki.teamfortress.com/wiki/File:RED_Teleporter.png)
- [Main menu backgrounds](https://wiki.teamfortress.com/wiki/Main_menu)
- [Foundry overview](https://wiki.teamfortress.com/wiki/File:Foundry_overview.png)
- [Viaduct overview](https://wiki.teamfortress.com/wiki/File:Viaduct_overview.png)
- [Upward screenshot](https://wiki.teamfortress.com/wiki/File:Upward1.png)
- [2Fort map image](https://wiki.teamfortress.com/wiki/File:2Fort.png)
- [Casual Mode](https://wiki.teamfortress.com/wiki/Casual_Mode)
- [Crafting](https://wiki.teamfortress.com/wiki/Crafting)
- [Australium Bar Model](https://wiki.teamfortress.com/wiki/File:Australium_Bar_Model.png)
- [Magic spells](https://wiki.teamfortress.com/wiki/Magic_spells)
- [Credits](https://wiki.teamfortress.com/wiki/Credits)
- [Duck Journal](https://wiki.teamfortress.com/wiki/Duck_Journal)
- [TF2 fonts](https://wiki.teamfortress.com/wiki/Fonts)
- [TF2 extended font source](https://github.com/jakadak/TF2-extended-fonts)
- [TF2 ConTracker reference](https://wiki.teamfortress.com/wiki/ConTracker)
- [Robot class portrait reference](https://www.reddit.com/media?url=https%3A%2F%2Fpreview.redd.it%2Frobot-class-portraits-v0-oxt2kc8s5x0g1.png%3Fwidth%3D720%26format%3Dpng%26auto%3Dwebp%26s%3De53bf88a6aec04c7740ffd4e13f2d3436c840c55)

The underlying game media remains Valve-owned or community-authored media.
Renown only uses these files as interface references and credits the source
pages above.

art/badlands.webp (the field map, also on the AOT site), art/outpost-dusk.webp
(the default lobby art) and update/hero.webp and update/extraction.webp (the
update page) have no record of being made or commissioned for Renown, so they
are treated as not ours and are not in git: like the TF2 files, they live in
the private tf-assets store, listed in tools/tf-assets/manifest.txt, and
tools/tf-assets/fetch.sh puts them in place. One that turns out to be ours can
come back into git with a note on its source.
