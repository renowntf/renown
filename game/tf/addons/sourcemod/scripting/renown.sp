#pragma semicolon 1
#pragma newdecls required

#include <clientprefs>
#include <dbi>
#include <sdkhooks>
#include <sdktools>
#include <sourcemod>
#include <tf2>
#include <tf2_stocks>

// Optional extensions. The plugin still tracks locally when HTTP dependencies
// are absent; the server-config and sync adapters activate when installed.
// SourceMod's core include defines these macros globally, so clear them before
// loading optional integrations or the plugin will refuse to load without each
// missing extension/plugin.
#undef REQUIRE_EXTENSIONS
#undef REQUIRE_PLUGIN
#tryinclude <SteamWorks>
#tryinclude <ripext>
#tryinclude <tf2attributes>
#tryinclude <tf_econ_data>
#tryinclude <entcontrol>
#tryinclude <navmesh>

#include "renown/common.inc"
#include "renown/chat.inc"
#include "renown/sounds.inc"
#include "renown/announcements.inc"
#include "renown/spawn_safety.inc"
#include "renown/database.inc"
#include "renown/progression.inc"
#include "renown/contracts.inc"
#include "renown/ads.inc"
#include "renown/drops.inc"
#include "renown/modes.inc"
#include "renown/mvm_context.inc"
#include "renown/aot.inc"
#include "renown/navgen.inc"
#include "renown/team_objectives.inc"
#include "renown/revives.inc"
#include "renown/tiers.inc"
#include "renown/spells.inc"
#include "renown/spellshop.inc"
#include "renown/skeletons.inc"
#include "renown/leaderboards.inc"
#include "renown/sync.inc"
#include "renown/loadout.inc"
#include "renown/live.inc"
#include "renown/playlist.inc"
#include "renown/extraction.inc"
#include "renown/escort.inc"
#include "renown/robots.inc"
#include "renown/achievements.inc"
#include "renown/ui.inc"
#include "renown/menu.inc"
#include "renown/timer.inc"
#include "renown/topdown.inc"
#include "renown/events.inc"

public Plugin myinfo =
{
    name = "Renown",
    author = "renown.tf",
    description = "Missions, endless Expeditions, AOT, persistent progression, and server-side leaderboards",
    version = RENOWN_VERSION,
    url = RENOWN_WEB_URL,
};

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int err_max)
{
    // Optional plugins may be missing; the natives they own are then unbound.
    MarkRenownLoadoutNativesOptional();
    return APLRes_Success;
}

public void OnPluginStart()
{
    g_KeyHintTextMessage = GetUserMessageId("KeyHintText");
    g_Drops = new ArrayList(5);
    g_DisabledObjectiveFlags = new ArrayList();
    g_ReviveMarkers = new ArrayList(4);
    g_SpellDrops = new ArrayList(3);
    g_Skeletons = new ArrayList();
    g_RenownSpawnLocations = new ArrayList(4);
    for (int client = 1; client <= MaxClients; client++)
    {
        g_TopdownCamera[client] = INVALID_ENT_REFERENCE;
    }
    CreateRenownNavGenConVars();
    CreateRenownModeConVars();
    CreateRenownAdsConVars();
    CreateRenownCookies();
    InitRenownPlaylist();
    ConnectRenownDatabase();
    SetupNativeReviveSupport();
    LoadContracts();
    RegisterContractEventHooks();
    InitRenownLoadoutReports();
    RegisterRenownCommands();
    InitRenownTimer();
    InitRenownRobots();
    InitRenownAchievements();
    CreateRenownTimers();
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetClientState(client);
        if (IsClientInGame(client))
        {
            OnClientPutInServer(client);
        }
    }
    LogMessage("Renown %s loaded with server-side contracts and SQLite leaderboards", RENOWN_VERSION);
}

public void OnPluginEnd()
{
    for (int client = 1; client <= MaxClients; client++)
    {
    ResetRenownTopdownCamera(client);
    }
    StopRenownNavGeneration();
    RenownPlaylistPluginEnd();
    FinishRenownRun(false);
    PersistRenownSpawnLocations();
    FlushAllPlayers();
    KillRenownModeTimers();
    delete g_Database;
    delete g_RenownSpawnLocations;
}

public void OnMapStart()
{
    CreateRenownTimers();
    RenownMapStart();
    RenownRobotsMapStart();
    RenownPlaylistMapStart();
    RenownNavGenMapStart();
    StartRenownVppAdsTimer();
    RequestServerContractConfig();
    SyncRenownServerHeartbeat();
}

public void OnMapEnd()
{
    ResetRenownMapTimerHandles();
    // Before FinishRenownRun: a timed run ends quietly with the map.
    OnRenownTimerMapEnd();
    FinishRenownRun(false);
    PersistRenownSpawnLocations();
    FlushAllPlayers();
    // The robots met on this map, while the mission's name is still known.
    RenownRobotsMapEnd();
    StopTeamObjectives();
    StopRenownVppAdsTimer();
    RenownPlaylistMapEnd();
    // Map-change timers die here, so drop anything they were going to show.
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetRenownXpNotice(client);
        g_RenownGreetPendingUserId[client] = 0;
    }
}

public void OnConfigsExecuted()
{
    ApplyRenownConfiguration();
    QueueExpeditionAutoReadyAll();
    // After renown_mode is applied: the playlist answer overrides it.
    RenownPlaylistConfigsExecuted();
}

public void OnClientPutInServer(int client)
{
    ResetClientState(client);
    // Per-connection feedback state. Kept out of ResetClientState because
    // LoadPlayerState calls that again once cookies arrive.
    ResetRenownXpNotice(client);
    ResetRenownHaul(client);
    ResetRenownRobotClient(client);
    g_RenownGreetPendingUserId[client] = 0;
    OnRenownTimerClientPutInServer(client);
    SDKHook(client, SDKHook_OnTakeDamage, OnTakeDamage);
    if (AreClientCookiesCached(client))
    {
        LoadPlayerState(client);
    }
}

public void OnClientCookiesCached(int client)
{
    LoadPlayerState(client);
    LoadRenownTimerHudPreference(client);
}

public void OnClientDisconnect(int client)
{
    ResetRenownTopdownCamera(client);
    // Before the contract snapshot below, so the robot counts leave with it.
    OnRenownRobotClientDisconnect(client);
    if (IsRenownPlayer(client) && g_StateLoaded[client])
    {
        SavePlayerState(client);
        SyncPlayer(client);
    }
    SDKUnhook(client, SDKHook_OnTakeDamage, OnTakeDamage);
    // A haul that was not extracted leaves with the merc.
    ResetRenownHaul(client);
    g_BotTier[client] = -1;
    g_BotBaseHealth[client] = 0;
    g_DefenderBot[client] = false;
}

public void OnGameFrame()
{
    TickRenownTopdownCamera();
}

public Action OnTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (damage <= 0.0)
    {
        return Plugin_Continue;
    }
    Action result = ApplyRenownGlassCannon(victim, attacker, damage) ? Plugin_Changed : Plugin_Continue;
    if (IsThreatClient(victim) && IsRenownPlayer(attacker))
    {
        AddStat(attacker, Stat_Damage, RoundToFloor(damage));
        if (GetThreatTier(victim) >= Tier_Commando)
        {
            AddStat(attacker, Stat_BossDamage, RoundToFloor(damage));
        }
    }
    if (IsRenownPlayer(victim))
    {
        AddStat(victim, Stat_DamageTaken, RoundToFloor(damage));
        g_LastDamageTime[victim] = GetGameTime();
    }
    return result;
}

public void OnEntityCreated(int entity, const char[] classname)
{
    HandleRenownEntityCreated(entity, classname);
    HandleRenownPlaylistEntityCreated(entity, classname);
    HandleRenownRobotEntityCreated(entity, classname);
}

public void OnEntityDestroyed(int entity)
{
    // Every list below holds references to networked, non-player entities
    // (drops, spell pickups, skeletons, revive markers). Players, the world
    // and non-networked entities (passed as negative references) can never
    // match, so skip the four list scans for them.
    if (entity <= MaxClients)
    {
        return;
    }
    RemoveDropRecord(entity);
    RemoveSpellDropRecord(entity);
    RemoveSkeletonRecord(entity);
    HandleRenownEntityDestroyed(entity);
}
