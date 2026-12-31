#if defined _RENOWN_PLAYLIST_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_INCLUDED

// Playlists: the public queues (Missions, Expeditions, Blitz, Elite Ops, Raid,
// Escort and the others below) share one schedule that the Renown API serves.
// A server with renown_playlist set asks the API at every map start what to
// run on the current map (mode, popfile, start wave, modifiers, XP
// multiplier, the objective of Raid and Escort) and which map comes next, and moves on to
// that map when a run ends.
//
// With renown_playlist empty none of this runs and renown_mode decides the
// mode exactly as before. If the API cannot be reached the current map keeps
// running with plain rules and the next map asks again.

// The heartbeat names them, so the API only sends a server one it runs. A
// playlist answer packs the index in 4 bits: 16 at most (playlist_api.inc).
#define RENOWN_PLAYLIST_COUNT 10
// renown_playlist "aot": the server runs Attack on Teufort and stays in the
// pool, so the queue can move it to a playlist and back (server_pool.inc).
#define RENOWN_AOT_TYPE "aot"
#define RENOWN_MODIFIER_COUNT 23
#define RENOWN_MAX_MODIFIER_PARTS 12
#define RENOWN_PLAYLIST_TITLE_LENGTH 96
// Room for a Steam Workshop id, a number of up to 20 digits.
#define RENOWN_WORKSHOP_ID_LENGTH 24
#define RENOWN_PLAYLIST_TICK 15.0
#define RENOWN_PLAYLIST_RETRY_SECONDS 300.0
#define RENOWN_PLAYLIST_EMPTY_COOLDOWN 60.0
#define RENOWN_PLAYLIST_EMPTY_DELAY 2.0
#define RENOWN_PLAYLIST_ADMIN_DELAY 5.0
#define RENOWN_PLAYLIST_FETCH_FALLBACK 8.0
#define RENOWN_PLAYLIST_NOTICE_DELAY 7.0
// Consecutive map changes made because the map was out of its window. If the
// API keeps saying the new map is out of window too, stop instead of looping.
#define RENOWN_PLAYLIST_MAX_BLIND_CHANGES 3
#define RENOWN_PLAYLIST_MAX_JUMP_ATTEMPTS 3
#define RENOWN_LOW_GRAVITY_SCALE 0.4
#define RENOWN_GLASS_CANNON_SCALE 1.5
// x10: cash per credit, clip and reserve ammo, all ten times.
#define RENOWN_X10_SCALE 10
#define RENOWN_ELITE_SURGE_GRADES 1
#define RENOWN_BLOODLUST_HEAL 40
#define RENOWN_HARDCORE_RESPAWN_LOCK 99999.0
#define RENOWN_DEATHFLAG_DEADRINGER 32
// A playlist window without Big Squad runs TF2's stock team of 6 mercs.
#define RENOWN_STOCK_SQUAD 6
#define RENOWN_BIG_SQUAD 10

char g_RenownPlaylistIds[RENOWN_PLAYLIST_COUNT][] = { "missions", "expeditions", "blitz", "elite", "raid", "escort", "invasion", "gauntlet", "civilian", "fort" };
char g_RenownPlaylistLabels[RENOWN_PLAYLIST_COUNT][] = { "Missions", "Expeditions", "Blitz", "Elite Ops", "Raid", "Escort", "Invasion", "Gauntlet", "Civilian", "Defend the Fort" };

// Same order as RenownModifier. Labels and descriptions match the website.
char g_RenownModifierIds[RENOWN_MODIFIER_COUNT][] = { "glass_cannon", "elite_surge", "low_gravity", "bloodlust", "hardcore", "double_xp", "x10", "haunted", "no_respawn", "big_squad", "field_respawn", "spell_drops", "wild_magic", "crits_only", "instant_respawn", "fog", "big_and_tiny", "class_wars", "fast_hands", "randomizer", "grappling_hooks", "mannpower", "odd_jobs" };
char g_RenownModifierLabels[RENOWN_MODIFIER_COUNT][] = { "Glass Cannon", "Charge Surge", "Low Gravity", "Bloodlust", "Hardcore", "Double XP", "x10", "Haunted", "No Respawns", "Big Squad", "Field Respawn", "Spell Drops", "Wild Magic", "Crits Only", "Instant Respawn", "Fog", "Big and Tiny", "Class Wars", "Fast Hands", "Randomizer", "Grappling Hooks", "Mannpower", "Odd Jobs" };
char g_RenownModifierDescriptions[RENOWN_MODIFIER_COUNT][] =
{
    "Mercs deal 50% more damage and take 50% more damage.",
    "Every robot rolls one charge higher: more Australium and Cursed robots, with more loot.",
    "Gravity drops to 40%.",
    "No passive regen. Every robot you destroy heals you 40 health.",
    "No grave revives. Downed mercs come back when the wave ends.",
    "Renown XP from credits, kills and playtime counts twice.",
    "Ten times the cash, clip and ammo, against robots with 2.5 times the health.",
    "A Halloween boss crashes every other wave. Take it down for bonus XP.",
    "Downed mercs never respawn. Only a grave revive brings them back. If every merc is down, the robots take the wave and it starts again.",
    "The team holds up to 10 mercs instead of 6.",
    "Downed mercs respawn where they fell, not at base.",
    "Spell books turn up around the map. Each holds a random spell for one cast.",
    "Your spell book always holds a random spell, and robots have 20% more health.",
    "Every hit a merc or their Sentry Gun lands on a robot or Tank is a critical hit. Robots have twice the health.",
    "A downed merc is back at base half a second later, all wave long.",
    "Thick fog over the whole map: nobody sees far, and robots only notice you up close too.",
    "Common robots are a third bigger and mercs are a third smaller. Giants and bosses keep their size.",
    "The whole squad plays one class, rolled at the start of each map.",
    "Mercs run 20% faster and reload in 40% less time.",
    "Every spawn rolls you a class and weapons for it. Your upgrades come back as credits each time.",
    "Every merc carries a Grappling Hook. Hold mouse3 to fire it and be pulled along.",
    "Mannpower powerups turn up around the map. Walk over one to take it, and press your drop key to pass it on.",
    "Each of your weapons gets one thing better and one thing worse, rolled again every wave.",
};

enum
{
    PlaylistFetch_MapStart,
    PlaylistFetch_Rotation,
    PlaylistFetch_Refresh,
};

enum RenownRotationStage
{
    Rotation_Idle,
    Rotation_Fetching,
    Rotation_Scheduled,
};

enum RenownRotationReason
{
    Rotation_RunEnd,
    Rotation_Empty,
    Rotation_Admin,
    Rotation_AdminOff,
};

// "attack" or "defend": the side of an AOT mission (aot_side.inc).
#define RENOWN_AOT_SIDE_LENGTH 8

// One answer from GET /api/renown/playlists/{id}/server.
enum struct RenownPlaylistSnapshot
{
    int playlist;
    bool inWindow;
    bool expedition;
    char popfile[RENOWN_MAX_RUN_MISSION];
    // The AOT side the API names for this map, empty when none.
    char aotSide[RENOWN_AOT_SIDE_LENGTH];
    char title[RENOWN_PLAYLIST_TITLE_LENGTH];
    int startWave;
    int modifierBits;
    // The modifiers as the API sent them: modifierBits drops the ones the
    // loaded mission cannot run.
    int askedModifierBits;
    float xpMultiplier;
    // A RenownObjective: the API's "objective", none when it does not send one.
    int objective;
    // Unix time the current window ends, 0 when the API did not say.
    int windowEndsAt;
    char nextMap[PLATFORM_MAX_PATH];
    // Set when the next map is a Steam Workshop map: its Workshop id.
    char nextWorkshopId[RENOWN_WORKSHOP_ID_LENGTH];
    char nextPopfile[RENOWN_MAX_RUN_MISSION];
    char nextAotSide[RENOWN_AOT_SIDE_LENGTH];
    char nextTitle[RENOWN_PLAYLIST_TITLE_LENGTH];
    bool nextExpedition;
    int nextStartWave;
    // Set when the queue took this empty server over for another playlist
    // (the servers form one pool): the playlist to switch to.
    char switchPlaylist[32];
}

ConVar g_CvarPlaylist;
ConVar g_CvarPlaylistRotateDelay;
ConVar g_CvarBlitzCashPercent;
ConVar g_CvarGravity;

// This map's answer. Only valid while g_PlaylistActive is true.
RenownPlaylistSnapshot g_Playlist;
bool g_PlaylistActive;
// The answer fetched just before a map change, so the change uses the
// freshest next map.
RenownPlaylistSnapshot g_PlaylistFresh;
bool g_PlaylistFreshValid;
// Bumped on every map start, map end and playlist switch. HTTP answers and
// timers carry the value they were started with and are dropped when it no
// longer matches, so an answer for the previous map never touches this one.
int g_PlaylistSerial;
Handle g_PlaylistTimer;
bool g_PlaylistOutOfWindow;
bool g_PlaylistExpiryChecked;
float g_PlaylistNextRetryAt;
float g_PlaylistNextEmptyRotationAt;
RenownRotationStage g_PlaylistRotationStage = Rotation_Idle;
RenownRotationReason g_PlaylistRotationReason = Rotation_RunEnd;
int g_PlaylistNoticeUserId[MAXPLAYERS + 1];
int g_PlaylistJumpAttempts;
float g_PlaylistNextJumpAt;

// These survive map changes on purpose.
char g_PlaylistPendingMap[PLATFORM_MAX_PATH];
// The name the engine loads for g_PlaylistPendingMap. It differs for a Steam
// Workshop map, which is loaded as "workshop/<id>".
char g_PlaylistPendingLevel[PLATFORM_MAX_PATH];
char g_PlaylistPendingPopfile[RENOWN_MAX_RUN_MISSION];
// The AOT side g_PlaylistPendingMap loads for (aot_side.inc).
char g_PlaylistPendingAotSide[RENOWN_AOT_SIDE_LENGTH];
int g_PlaylistBlindChanges;
bool g_PlaylistBlindWarned;
bool g_PlaylistFailureLogged;
char g_PlaylistBadIdLogged[64];
char g_PlaylistMissingMapLogged[PLATFORM_MAX_PATH];
// sm_renown_mode outlives the server.cfg that runs on every map change:
// the admin's choice is put back after configs execute until the server
// restarts or "sm_renown_mode default" hands control back to the config.
bool g_PlaylistAdminOverrideSet;
char g_PlaylistAdminOverride[32];
ConVar g_CvarPlaylistHeld;
// 1 while the held switch is an admin's, not the queue's (#151).
ConVar g_CvarPlaylistAdminHeld;

bool g_LowGravityApplied;
float g_LowGravityOriginal;

bool g_HardcoreRespawnPropChecked;
bool g_HardcoreRespawnPropOk;
bool g_HardcoreLockActive;
float g_HardcoreSavedRespawnTime;

// ---- Setup and map lifecycle ----------------------------------------------

void CreateRenownPlaylistConVars()
{
    g_CvarPlaylist = CreateConVar("renown_playlist", "", "Playlist this server runs: missions, expeditions, blitz, elite, raid, escort, invasion, gauntlet, civilian, fort, or aot for Attack on Teufort. Empty keeps renown_mode, never rotates maps and leaves the pool.", FCVAR_NOTIFY);
    g_CvarPlaylistRotateDelay = CreateConVar("renown_playlist_rotate_delay", "25", "Seconds between the end of a playlist run and the change to the next map", _, true, 5.0, true, 120.0);
    g_CvarBlitzCashPercent = CreateConVar("renown_blitz_cash_percent", "1.0", "Share of the skipped waves' credits players start with when a playlist starts at a late wave (1.0 = every credit collected)", _, true, 0.0, true, 2.0);
    CreateRenownServerPoolConVars();
    CreateRenownServerBrowserConVars();
    // The switch outlives a reload of this plugin (a new build loads at the
    // next map change): TF2 keeps a cvar's value when its plugin reloads, so
    // the switch comes back from it. Never in a config (FCVAR_DONTRECORD).
    // Without it the queue's switch to Invasion was lost when a new build
    // loaded during the map change, and the config's Gauntlet came back (#146).
    g_CvarPlaylistHeld = CreateConVar("renown_playlist_held", "", "Set by Renown: the mode an admin or the queue switched this server to, kept until the server restarts. Do not set it in a config.", FCVAR_DONTRECORD);
    g_CvarPlaylistAdminHeld = CreateConVar("renown_playlist_admin_held", "0", "Set by Renown: 1 while the held mode is an admin's sm_renown_mode, so the pool leaves this server alone until a queue order or sm_renown_mode default. Do not set it in a config.", FCVAR_DONTRECORD, true, 0.0, true, 1.0);
    RestoreRenownHeldPlaylist();
    CreateRenownPlaylistMapCycle();
    CreateRenownPlayModifierConVars();
}

// Whether an admin's sm_renown_mode holds the mode (#151): the API's walk-in
// rule then never moves this empty server. A queue order still does.
bool IsRenownModeAdminHeld()
{
    return g_PlaylistAdminOverrideSet && g_CvarPlaylistAdminHeld != null && g_CvarPlaylistAdminHeld.BoolValue;
}

void SetRenownModeAdminHeld(bool held)
{
    if (g_CvarPlaylistAdminHeld != null)
    {
        g_CvarPlaylistAdminHeld.SetBool(held);
    }
}

// After a reload: the switch the last build held, if any.
void RestoreRenownHeldPlaylist()
{
    char held[32];
    g_CvarPlaylistHeld.GetString(held, sizeof(held));
    TrimString(held);
    if (held[0] != '\0' && !g_PlaylistAdminOverrideSet)
    {
        g_PlaylistAdminOverrideSet = true;
        strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), held);
        LogMessage("Renown keeps the switch to %s over the plugin reload", held);
    }
}

// An admin's or the queue's switch, held until the server restarts.
void HoldRenownPlaylistOverride(const char[] id)
{
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), id);
    if (g_CvarPlaylistHeld != null)
    {
        g_CvarPlaylistHeld.SetString(id);
    }
}

// Back to the config's playlist from the next map on.
void DropRenownPlaylistOverride()
{
    g_PlaylistAdminOverrideSet = false;
    g_PlaylistAdminOverride[0] = '\0';
    if (g_CvarPlaylistHeld != null)
    {
        g_CvarPlaylistHeld.SetString("");
    }
    SetRenownModeAdminHeld(false);
}

void InitRenownPlaylist()
{
    g_CvarGravity = FindConVar("sv_gravity");
    InitRenownAotSide();
    InitRenownSquadModifiers();
    InitRenownBotMultiplier();
}

void RegisterRenownPlaylistCommands()
{
    RegConsoleCmd("sm_playlist", CommandRenownPlaylistInfo, "Show this server's playlist, modifiers, window and next map");
    // The old name of sm_renown_mode (ui.inc), kept for scripts and RCON.
    RegAdminCmd("sm_renown_playlist", CommandRenownPlaylistSwitch, ADMFLAG_CHANGEMAP, "Same as sm_renown_mode");
}

void RenownPlaylistMapStart()
{
    // A new map gives every merc fresh attributes.
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownX10Applied[client] = false;
    }
    g_PlaylistSerial++;
    g_PlaylistActive = false;
    g_PlaylistFreshValid = false;
    g_PlaylistOutOfWindow = false;
    g_PlaylistExpiryChecked = false;
    g_PlaylistRotationStage = Rotation_Idle;
    g_PlaylistJumpAttempts = 0;
    g_PlaylistNextJumpAt = 0.0;
    g_PlaylistNextRetryAt = GetEngineTime() + RENOWN_PLAYLIST_RETRY_SECONDS;
    g_PlaylistNextEmptyRotationAt = 0.0;
    g_RunStartWave = 1;
    for (int client = 0; client <= MaxClients; client++)
    {
        g_PlaylistNoticeUserId[client] = 0;
    }
    g_HardcoreLockActive = false;
    ForgetRenownSquadModifiers();
    ResetRenownBotMultiplier();
    ClearRenownModifiers();
    if (g_PlaylistTimer == null)
    {
        g_PlaylistTimer = CreateTimer(RENOWN_PLAYLIST_TICK, Timer_RenownPlaylistTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void RenownPlaylistMapEnd()
{
    RenownPlayerMissionMapEnd();
    g_PlaylistSerial++;
    // SourceMod closes TIMER_FLAG_NO_MAPCHANGE timers on map change.
    g_PlaylistTimer = null;
    g_PlaylistActive = false;
    g_PlaylistRotationStage = Rotation_Idle;
    // The gamerules entity goes away with the map, so there is nothing to
    // restore for the hardcore respawn lock.
    g_HardcoreLockActive = false;
    ForgetRenownSquadModifiers();
    ClearRenownModifiers();
    ClearRenownExpeditionBoosts();
}

void RenownPlaylistPluginEnd()
{
    ClearRenownExpeditionBoosts();
    ReleaseRenownHardcoreLock(false);
    RestoreRenownLowGravity();
    ClearRenownSquadModifiers();
    RestoreRenownPlaylistMapCycle();
    // The server keeps these over a reload: the next build would take an
    // Expedition's values for TF2's own, and a Gauntlet would play with them.
    RestoreRenownExpeditionPublic();
    RestoreRenownExpeditionCvars();
    // The same for the map votes of Attack on Teufort (server_pool.inc).
    ApplyRenownAotVotes(false);
}

void RenownPlaylistConfigsExecuted()
{
    if (g_PlaylistPendingMap[0] != '\0' && !StrEqual(g_PlaylistPendingMap, g_CurrentMap, false))
    {
        g_PlaylistPendingMap[0] = '\0';
        g_PlaylistPendingPopfile[0] = '\0';
        g_PlaylistPendingAotSide[0] = '\0';
    }
    if (g_PlaylistAdminOverrideSet)
    {
        SetConVarString(g_CvarPlaylist, g_PlaylistAdminOverride);
    }
    // Attack on Teufort in the pool: its maps and votes (server_pool.inc).
    RenownServerPoolConfigsExecuted();
    ApplyRenownPlaylistMapCycle();
    // A workshop mission a party started here is fetched now.
    RenownPlayerMissionConfigsExecuted();
    if (GetConfiguredRenownPlaylist() < 0)
    {
        return;
    }
    RequestRenownPlaylistState(PlaylistFetch_MapStart);
}

// The 2x to 10x Bots modifiers (#197).
#include "renown/bot_multiplier.inc"
#include "renown/playlist_lookups.inc"

// The server browser's tags and Game column, named from the playlists.
#include "renown/server_browser.inc"

#include "renown/playlist_api.inc"

#include "renown/playlist_api_parse.inc"

#include "renown/playlist_apply.inc"

#include "renown/playlist_rotation.inc"

// TF2's own map change after a won mission waits for the playlist's (#221).
#include "renown/playlist_map_cycle.inc"

#include "renown/playlist_modifiers.inc"
// Expedition steady money, paid ten times with x10 Cash.
#include "renown/exp_cash.inc"
// What of both TF2 forgets at a round start and a Refund (#990).
#include "renown/extra_cash.inc"

#include "renown/playlist_effects.inc"

#include "renown/playlist_no_respawn.inc"

// Crits Only, Instant Respawn, Big and Tiny, Class Wars, Fast Hands and Fog
// (#195).
#include "renown/playlist_squad_modifiers.inc"
#include "renown/playlist_fog.inc"
// Randomizer (#195), Grappling Hooks, Mannpower and Odd Jobs (#196).
#include "renown/playlist_play_modifiers.inc"

#include "renown/playlist_notices.inc"

// Any server runs any type: Attack on Teufort in the pool.
#include "renown/server_pool.inc"
// The side of an AOT mission, set before the map loads and kept (#177).
#include "renown/aot_side.inc"
