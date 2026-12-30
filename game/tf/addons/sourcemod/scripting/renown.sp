#pragma semicolon 1
#pragma newdecls required

#include <clientprefs>
#include <dbi>
#include <sdkhooks>
#include <sdktools>
#include <dhooks>
#include <sourcemod>
#include <tf2>
#include <tf2_stocks>

// Optional extensions: without the HTTP ones the plugin tracks locally. The
// core include requires every extension and plugin by default, so clear that
// first or the plugin will not load without each one.
#undef REQUIRE_EXTENSIONS
#undef REQUIRE_PLUGIN
#tryinclude <ripext>
#tryinclude <tf2attributes>
#tryinclude <tf_econ_data>
#tryinclude <entcontrol>
#tryinclude <navmesh>
// Attack on Teufort (aot.smx), optional: Renown loads without it.
#include <aot>

#include "renown/common.inc"
#include "renown/json.inc"
#include "renown/http.inc"
#include "renown/names.inc"
#include "renown/numbers.inc"
#include "renown/merc_names.inc"
#include "renown/chat.inc"
#include "renown/sounds.inc"
#include "renown/announcements.inc"
// The annotations and outlines that mark a place for the mercs.
#include "renown/world_marker.inc"
#include "renown/spawn_safety.inc"
#include "renown/database.inc"
#include "renown/bars.inc"
#include "renown/bars_queue.inc"
// Play counts only in a wave (contracts, mastery, records).
#include "renown/wave_counting.inc"
#include "renown/progression.inc"
#include "renown/contracts.inc"
#include "renown/ads.inc"
#include "renown/drops.inc"
#include "renown/modes.inc"
#include "renown/mission_files.inc"
#include "renown/mvm_context.inc"
#include "renown/aot_bridge.inc"
#include "renown/navgen.inc"
#include "renown/team_objectives.inc"
#include "renown/revives.inc"
#include "renown/tiers.inc"
// Overcharged, Megacharged and Chaos robots, and the Chaos traits.
#include "renown/charge.inc"
#include "renown/charge_look.inc"
#include "renown/chaos.inc"
#include "renown/spells.inc"
// Spells never hurt their caster or teammates.
#include "renown/spell_friendly_fire.inc"
#include "renown/spellshop.inc"
#include "renown/expedition_extras.inc"
#include "renown/skeletons.inc"
#include "renown/leaderboards.inc"
#include "renown/tf_loadout.inc"
#include "renown/heartbeat.inc"
// !version (version.inc); game events, error log lines and !report (trace.inc).
#include "renown/version.inc"
#include "renown/trace.inc"
#include "renown/sync.inc"
#include "renown/sync_payload.inc"
#include "renown/player_config.inc"
#include "renown/server_config.inc"
#include "renown/live.inc"
#include "renown/playlist.inc"
#include "renown/extraction.inc"
#include "renown/bosses.inc"
// Objective health on TF2's boss bar (#189), shared by Escort, Raid and side quests.
#define OBJECTIVE_HEALTH_CHAT RenownChatAll
#define OBJECTIVE_HEALTH_WARN_TEXT "{error}%s is in trouble{reset}: {value}%d%%{reset} health left"
#define OBJECTIVE_HEALTH_CVAR_PREFIX "renown_"
#define OBJECTIVE_HEALTH_COMMAND "sm_renown_objective_health"
#include "renown/objective_hud.inc"
#include "renown/escort.inc"
// The Raid and Escort playlists: their timed objective, its clock, the
// raid itself and how an objective ends the run.
#include "renown/objective_clock.inc"
#include "renown/run_objective.inc"
#include "renown/run_outcome.inc"
#include "renown/raid.inc"
#include "renown/objective_endless.inc"
// The Civilian mode and the Expeditions' side quests.
#include "renown/sidequest.inc"
#include "renown/story.inc"
#include "renown/last_robots.inc"
#include "renown/robots.inc"
// Weapon mastery: the roster's item indexes (generated) and the counts.
#include "renown/weapons_table.inc"
#include "renown/weapons.inc"
#include "renown/achievements.inc"
#include "renown/class_mastery.inc"
#include "renown/sync_payouts.inc"
#include "renown/sync_payout_ids.inc"
#include "renown/birthdays.inc"
#include "renown/daily_duty.inc"
#include "renown/contract_rotation.inc"
#include "renown/season_pass.inc"
// Class XP and play time, season overtime, prestige and star news.
#include "renown/levels.inc"
#include "renown/tokens.inc"
#include "renown/motd.inc"
#include "renown/ui.inc"
#include "renown/menu.inc"
#include "renown/timer.inc"
#include "renown/end_screen.inc"
#include "renown/join_motd.inc"
#include "renown/ratings.inc"
#include "renown/crew.inc"
// Who cleared each wave and completed the run, and the private server gate.
#include "renown/wave_credit.inc"
#include "renown/mvm_stats.inc"
#include "renown/private_server.inc"
// Star times: each wave's par from its popfile (wave_pars.inc).
#include "renown/wave_pars.inc"
#include "renown/events.inc"
#include "renown/cosmetics.inc"
#include "renown/adverts.inc"
// Other plugins' chat lines in Renown's voice; internal notes to the log.
#include "renown/chat_filter.inc"
#include "renown/smissmas.inc"
#include "renown/notifications.inc"
// The global chat with renown.tf and the other servers: !g and its poll.
#include "renown/global_chat.inc"
// Free-for-all Expeditions: sessions, spawns anywhere, public server.
#include "renown/exp.inc"
// Gauntlet: the squad's roguelike run on the Expedition engine.
#include "renown/gauntlet.inc"
// A merc who drops out keeps their seat a while; queued mercs hold the last ready-up.
#include "renown/shorthanded.inc"
// TF2's list of bought upgrades, sent in parts to a merc who comes back.
#include "renown/upgrade_list.inc"
#include "renown/teammate_glow.inc"
// Why a seat opened, and the leaver report (crash and back are no offence).
#include "renown/seat_leave.inc"
#include "renown/inbound.inc"
// A mission the queue started, and the server's ready so nobody presses F4.
#include "renown/queue_run.inc"
#include "renown/auto_ready.inc"
// Robot heads: drops, pick-ups and each merc's sack.
#include "renown/heads.inc"
// Gold bars and random loot in a match.
#include "renown/bar_drops.inc"
// Unit tests, in a test build only (RENOWN_TESTS=1, tools/plugin-test.ts).
#if defined RENOWN_TESTS
#include "renown/tests.inc"
#include "renown/charge_tests.inc"
#include "renown/bars_tests.inc"
#include "renown/bar_drops_tests.inc"
#include "renown/gauntlet_tests.inc"
#include "renown/tf_loadout_live_tests.inc"
#include "renown/heads_tests.inc"
#include "renown/heads_live_tests.inc"
#include "renown/spell_live_tests.inc"
#include "renown/live_tests.inc"
#include "renown/exp_tanks_tests.inc"
#include "renown/weapon_looks_tests.inc"
#include "renown/mvm_stats_tests.inc"
#include "renown/sidequest_tests.inc"
#endif

public Plugin myinfo =
{
    name = "Renown",
    author = "renown.tf",
    description = "Missions, endless Expeditions, AOT, persistent progression, and server-side leaderboards",
    version = RENOWN_PLUGIN_VERSION,
    url = RENOWN_WEB_URL,
};

public APLRes AskPluginLoad2(Handle myself, bool late, char[] error, int err_max)
{
    // Optional plugins may be missing; the natives they own are then unbound.
    MarkRenownTfLoadoutNativesOptional();
    // AOT's own !version stays quiet while this library is loaded: Renown's
    // answers for both (version.inc).
    RegPluginLibrary("renown");
    return APLRes_Success;
}

public void OnPluginStart()
{
    g_KeyHintTextMessage = GetUserMessageId("KeyHintText");
    g_Drops = new ArrayList(5);
    g_DisabledObjectiveFlags = new ArrayList();
    g_ReviveMarkers = new ArrayList(4);
    InitRenownSpellFriendlyFire();
    g_Skeletons = new ArrayList();
    g_RenownSpawnLocations = new ArrayList(4);
    CreateRenownNavGenConVars();
    CreateRenownModeConVars();
    CreateRenownAdsConVars();
    CreateRenownCookies();
    InitRenownMissionFiles();
    InitRenownPlaylist();
    ConnectRenownDatabase();
    SetupNativeReviveSupport();
    LoadContracts();
    RegisterContractEventHooks();
    RegisterRenownCommands();
    InitRenownTimer();
    InitRenownRobots();
    InitRenownAchievements();
    InitRenownRatings();
    InitRenownEndScreen();
    InitRenownJoinMotd();
    InitRenownBosses();
    InitRenownBirthdays();
    InitRenownRotation();
    CreateRenownCrewConVars();
    InitRenownCrew();
    CreateRenownSeatHoldConVars();
    InitRenownSeatHold();
    InitRenownUpgradeList();
    CreateRenownInboundConVars();
    InitRenownInbound();
    CreateRenownAutoReadyConVars();
    InitRenownAutoReady();
    InitRenownWaveCredit();
    InitRenownMvmStats();
    InitRenownPrivateServer();
    CreateRenownAdvertsConVars();
    InitRenownAdverts();
    InitRenownChatFilter();
    InitRenownCosmetics();
    InitRenownTfLoadout();
    InitRenownSmissmas();
    InitRenownNotifications();
    InitRenownGlobalChat();
    InitRenownChaos();
    InitRenownGauntlet();
    InitRenownStory();
    InitRenownHeads();
    InitRenownLastRobots();
    InitRenownTeammateGlow();
    InitRenownVersion();
    InitRenownTrace();
#if defined RENOWN_TESTS
    InitRenownTests();
#endif
    CreateRenownTimers();
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetClientState(client);
        if (IsClientInGame(client))
        {
            OnClientPutInServer(client);
        }
    }
    LogMessage("Renown %s loaded with server-side contracts and SQLite leaderboards", RENOWN_PLUGIN_VERSION);
}

public void OnPluginEnd()
{
    StopRenownNavGeneration();
    HoldRenownPayouts();
    RenownPlaylistPluginEnd();
    FinishRenownRun(false);
    PersistRenownSpawnLocations();
    FlushAllPlayers();
    KillRenownModeTimers();
    RestoreRenownTfBirthday();
    RestoreRenownPrivateBrowser();
    RemoveRenownTitleTexts();
    delete g_Database;
    delete g_RenownSpawnLocations;
}

public void OnMapStart()
{
    CreateRenownTimers();
    ReleaseRenownPayouts();
    RenownRadarMapStart();
    RenownMapStart();
    // A new map is a new run: no leave of the last one is taken back here.
    ClearRenownSeatLeavers();
    RenownTraceMapStart();
    RenownRobotsMapStart();
    RenownPlaylistMapStart();
    RenownNavGenMapStart();
    StartRenownVppAdsTimer();
    RenownAdvertsMapStart();
    RenownCosmeticsMapStart();
    RenownBoardsMapStart();
    RenownSmissmasMapStart();
    RenownNotificationsMapStart();
    RenownHeadsMapStart();
    RenownGlobalChatMapStart();
    RequestServerContractConfig();
    SyncRenownServerHeartbeat();
}

public void OnMapEnd()
{
    ResetRenownMapTimerHandles();
    // Before the last syncs of the map (sync_payout_ids.inc).
    HoldRenownPayouts();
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
    RenownTraceMapEnd();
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
    // After the cfg files, which may set tf_birthday themselves.
    ApplyRenownTfBirthday();
    QueueRenownAutoReadyAll();
    // After renown_mode is applied: the playlist answer overrides it.
    RenownPlaylistConfigsExecuted();
    RenownAdvertsConfigsExecuted();
    // After the cfg files and the playlist: spells for this mode, and no
    // dropped weapons in any (expedition_extras.inc).
    ApplyRenownExtras();
    RenownServerBrowserConfigsExecuted();
    RenownTeammateGlowConfigsExecuted();
    // AOT's side settings, once a map is loaded (aot_side.inc).
    RenownAotSideConfigsExecuted();
}

public void OnClientPutInServer(int client)
{
    ResetClientState(client);
    // Per-connection feedback state. Kept out of ResetClientState because
    // LoadPlayerState calls that again once cookies arrive.
    ResetRenownXpNotice(client);
    ResetRenownHaul(client);
    ResetRenownRobotClient(client);
    ResetRenownBirthdayClient(client);
    ResetRenownDutyClient(client);
    ResetRenownRotationClient(client);
    ResetRenownTfLoadoutClient(client);
    ResetRenownNotificationsClient(client);
    ResetRenownHeadClient(client);
    ResetRenownGlobalChatClient(client);
    ResetRenownChatFilterClient(client);
    ResetRenownBarsClient(client);
    ResetRenownPayoutsClient(client);
    g_RenownGreetPendingUserId[client] = 0;
    OnRenownTimerClientPutInServer(client);
    RenownWaveCreditClientPutInServer(client);
    // A merc who joins makes the server ask the API for its roster at once.
    RenownQueueClientPutInServer(client);
    SDKHook(client, SDKHook_OnTakeDamage, OnTakeDamage);
    // Gauntlet perks without tf2attributes, and Second Wind (gauntlet_effects.inc).
    HookRenownGauntletClient(client);
    HookRenownWeaponClient(client);
    if (AreClientCookiesCached(client))
    {
        LoadPlayerState(client);
    }
}

// The Steam ID is known now, before the client loads the map.
public void OnClientAuthorized(int client, const char[] auth)
{
    // A private server turns away anyone not on its list (private_server.inc).
    if (CheckRenownPrivateAdmission(client))
    {
        return;
    }
    CheckRenownCrewAdmission(client);
    RenownCosmeticsClientAuthorized(client);
    RenownWaveCreditClientAuthorized(client);
    RetryRenownPlayerState(client);
}

public void OnClientCookiesCached(int client)
{
    LoadPlayerState(client);
    LoadRenownTimerHudPreference(client);
}

public void OnClientDisconnect(int client)
{
    ResetRenownModifierClient(client);
    ResetRenownInboundClient(client);
    ResetRenownAutoReadyClient(client);
    ResetRenownLastRobotsClient(client);
    // Before the contract snapshot below, so the robot counts leave with it.
    OnRenownRobotClientDisconnect(client);
    ResetRenownCosmeticsClient(client);
    // The syncs below are this merc's last from this game server.
    HoldRenownPayoutsFor(client);
    if (IsRenownPlayer(client) && g_StateLoaded[client])
    {
        if (g_RunActive && g_Mode == Mode_Expedition)
        {
            // Saves and syncs too (leaderboards.inc).
            RecordRenownLeavingExpeditionMerc(client);
        }
        else
        {
            if (g_RunActive)
            {
                BankRenownLeavingMerc(client);
            }
            SavePlayerState(client);
            SyncPlayer(client);
        }
    }
    // After their run was paid above: out of the Gauntlet squad.
    OnRenownGauntletClientDisconnect(client);
    // After the last report: the wave in play leaves with the merc.
    RenownWaveCreditClientDisconnect(client);
    SDKUnhook(client, SDKHook_OnTakeDamage, OnTakeDamage);
    // A haul that was not extracted leaves with the merc.
    ResetRenownHaul(client);
    // The robot heads went with the sync above, banked as they leave
    // (heads_sack.inc).
    ResetRenownHeadClient(client);
    g_BotTier[client] = -1;
    g_BotBaseHealth[client] = 0;
    ResetRenownChargeClient(client);
    ResetRenownBarsClient(client);
    ResetRenownPayoutsClient(client);
    g_DefenderBot[client] = false;
#if defined RENOWN_TESTS
    ReturnRenownTestClientToListTeam(client);
#endif
}

public void OnGameFrame()
{
    TickRenownFrame();
}

public Action OnTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype, int &weapon, float damageForce[3], float damagePosition[3], int damagecustom)
{
    if (damage <= 0.0)
    {
        return Plugin_Continue;
    }
    // Spells never hurt their caster or teammates (spell_friendly_fire.inc).
    if (BlockRenownSpellFriendlyFire(victim, attacker, inflictor, damagecustom))
    {
        damage = 0.0;
        return Plugin_Handled;
    }
    Action result = ApplyRenownModifierDamage(victim, attacker, damage, damagetype) ? Plugin_Changed : Plugin_Continue;
    if (ApplyRenownTierDamage(victim, attacker, damage))
    {
        result = Plugin_Changed;
    }
    if (ApplyRenownChaosDamage(victim, attacker, damage, damagetype))
    {
        result = Plugin_Changed;
    }
    // Gauntlet perks (gauntlet_combat.inc).
    if (ApplyRenownGauntletDamage(victim, attacker, damage))
    {
        result = Plugin_Changed;
    }
    if (IsThreatClient(victim) && IsRenownPlayer(attacker))
    {
        AddStat(attacker, Stat_Damage, RoundToFloor(damage));
        if (GetThreatTier(victim) >= Tier_Megacharged)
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
    OnRenownBossEntityCreated(entity, classname);
    HandleRenownSpellPickupCreated(entity, classname);
    HandleRenownDroppedWeaponCreated(entity, classname);
}
