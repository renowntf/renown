#if defined _RENOWN_TESTS_PLAYLISTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_PLAYLISTS_INCLUDED

// Unit tests: playlists and modifiers.
// Included from tests.inc.

void RunRenownPlaylistTests()
{
    RunRenownTestSuite("playlist names", RenownTest_PlaylistNames);
    RunRenownTestSuite("playlist formats", RenownTest_PlaylistFormats);
    RunRenownTestSuite("one map change after a won mission", RenownTest_PlaylistMapCycle);
    RunRenownTestSuite("modifiers", RenownTest_Modifiers);
    RunRenownTestSuite("modifiers match game-data", RenownTest_ModifierParity);
    RunRenownTestSuite("held modifiers stay off the plugin", RenownTest_HeldModifiers);
    RunRenownSquadModifierTests();
}

// ---------------------------------------------------------------- playlists

// TF2's own map change waits while a playlist runs, and is left as the server
// had it without one (playlist_map_cycle.inc).
public void RenownTest_PlaylistMapCycle()
{
    ConVar cycle = FindConVar("tf_mvm_victory_reset_time");
    AssertTrue("TF2 still has its map cycle's time", cycle != null);
    if (cycle == null)
    {
        return;
    }
    char playlist[64];
    g_CvarPlaylist.GetString(playlist, sizeof(playlist));
    g_CvarPlaylist.SetString("");
    ApplyRenownPlaylistMapCycle();
    float own = cycle.FloatValue;
    AssertTrue("no playlist: TF2 hears of a closed loot panel", Listener_RenownLootViewed(0, "done_viewing_loot", 0) == Plugin_Continue);

    g_CvarPlaylist.SetString("missions");
    ApplyRenownPlaylistMapCycle();
    ApplyRenownPlaylistMapCycle();
    AssertEq("playlist: TF2 waits", RoundToNearest(cycle.FloatValue), RoundToNearest(RENOWN_TF2_MAP_CYCLE_SECONDS));
    AssertTrue("playlist: a closed loot panel does not cut the wait", Listener_RenownLootViewed(0, "done_viewing_loot", 0) == Plugin_Handled);

    g_CvarPlaylist.SetString("");
    ApplyRenownPlaylistMapCycle();
    AssertEq("playlist gone: the server's own time is back", RoundToNearest(cycle.FloatValue), RoundToNearest(own));

    g_CvarPlaylist.SetString(playlist);
    ApplyRenownPlaylistMapCycle();
}

public void RenownTest_PlaylistNames()
{
    char text[32];
    strcopy(text, sizeof(text), "MvM_Decoy");
    LowercaseRenownString(text);
    AssertStrEq("lower case", text, "mvm_decoy");

    AssertTrue("popfile", IsRenownSafePopfileName("mvm_decoy_advanced.pop"));
    AssertTrue("popfile with +", IsRenownSafePopfileName("robot_x+y"));
    AssertFalse("empty popfile", IsRenownSafePopfileName(""));
    AssertFalse("popfile with ..", IsRenownSafePopfileName("../cfg/server"));
    AssertFalse("popfile with a command", IsRenownSafePopfileName("a;quit"));

    AssertFalse("workshop id of 5 digits", IsRenownWorkshopId("12345"));
    AssertTrue("workshop id of 6 digits", IsRenownWorkshopId("123456"));
    AssertTrue("workshop id of 23 digits", IsRenownWorkshopId("12345678901234567890123"));
    AssertFalse("workshop id of 24 digits", IsRenownWorkshopId("123456789012345678901234"));
    AssertFalse("workshop id with a letter", IsRenownWorkshopId("12345a"));

    AssertTrue("map", IsRenownSafeMapName("mvm_decoy"));
    AssertTrue("workshop map", IsRenownSafeMapName("workshop/123456"));
    AssertFalse("map with ..", IsRenownSafeMapName("a..b"));
    AssertFalse("map with a space", IsRenownSafeMapName("a b"));
    AssertFalse("empty map", IsRenownSafeMapName(""));

#if defined _ripext_included_
    // These two live with the playlist's HTTP code.
    bool expedition = false;
    AssertTrue("expedition mode", ParseRenownPlaylistMode("Expedition", expedition));
    AssertTrue("expedition flag", expedition);
    AssertTrue("rift mode", ParseRenownPlaylistMode("rift", expedition));
    AssertFalse("rift flag", expedition);
    AssertFalse("unknown mode", ParseRenownPlaylistMode("missions", expedition));

    AssertEq("start wave 0", ClampRenownStartWave(0), 1);
    AssertEq("start wave 5", ClampRenownStartWave(5), 5);
    AssertEq("start wave 999", ClampRenownStartWave(999), RENOWN_MAX_WAVE_RECORDS);
#endif
}

void ExpectMultiplier(float value, const char[] expected)
{
    char text[16];
    FormatRenownMultiplier(value, text, sizeof(text));
    AssertStrEq(expected, text, expected);
}

void ExpectDuration(int seconds, const char[] expected)
{
    char text[32];
    FormatRenownDuration(seconds, text, sizeof(text));
    AssertStrEq(expected, text, expected);
}

public void RenownTest_PlaylistFormats()
{
    ExpectMultiplier(1.5, "1.5");
    ExpectMultiplier(2.0, "2");
    ExpectMultiplier(1.25, "1.25");
    ExpectMultiplier(10.0, "10");
    ExpectMultiplier(0.0, "0");

    ExpectDuration(-5, "0s");
    ExpectDuration(59, "59s");
    ExpectDuration(60, "1m");
    ExpectDuration(3599, "59m");
    ExpectDuration(3600, "1h 00m");
    ExpectDuration(3725, "1h 02m");
    ExpectDuration(86400, "1d 0h");
    ExpectDuration(90000, "1d 1h");

    ExpectPlaylistLabel("a plain Expedition", true, RenownObjective_None, 1, "endless Expedition on Decoy");
    ExpectPlaylistLabel("a Raid is no Expedition", true, RenownObjective_Raid, 1, "Decoy");
    ExpectPlaylistLabel("an Escort is no Expedition", true, RenownObjective_Escort, 1, "Decoy");
    ExpectPlaylistLabel("a Gauntlet is no Expedition", true, RenownObjective_Gauntlet, 1, "Decoy");
    ExpectPlaylistLabel("a Civilian ends", true, RenownObjective_Civilian, 1, "Decoy");
    ExpectPlaylistLabel("a Fort ends", true, RenownObjective_Fort, 1, "Decoy");
    ExpectPlaylistLabel("a Mission", false, RenownObjective_None, 1, "Decoy");
    ExpectPlaylistLabel("a Blitz from a later wave", false, RenownObjective_None, 4, "Decoy from wave 4");
}

void ExpectPlaylistLabel(const char[] name, bool expedition, RenownObjective objective, int startWave, const char[] expected)
{
    char text[64];
    FormatRenownPlaylistLabel(text, sizeof(text), "Decoy", expedition, objective, startWave);
    AssertStrEq(name, text, expected);
}

public void RenownTest_Modifiers()
{
    AssertEq("one modifier", ParseRenownModifierCsv("glass_cannon"), 1);
    AssertEq("two with a space", ParseRenownModifierCsv("glass_cannon, double_xp"), (1 << 0) | (1 << 5));
    AssertEq("upper case", ParseRenownModifierCsv("GLASS_CANNON"), 1);
    AssertEq("nothing", ParseRenownModifierCsv(""), 0);
    AssertEq("an unknown one is skipped", ParseRenownModifierCsv("x10,not_a_modifier"), 1 << 6);

    char list[128];
    FormatRenownModifierList(0, list, sizeof(list));
    AssertStrEq("no bits", list, "no modifiers");
    FormatRenownModifierList((1 << 0) | (1 << 5), list, sizeof(list));
    AssertStrEq("two bits", list, "Glass Cannon, Double XP");

    // Big Squad: a playlist window without it is a stock team of 6.
    AssertEq("big_squad parses", ParseRenownModifierCsv("x10,big_squad"), (1 << 6) | (1 << view_as<int>(Modifier_BigSquad)));
    AssertEq("without Big Squad a config of 10 is cut to 6", RenownPlaylistSquadCap(10, false), RENOWN_STOCK_SQUAD);
    AssertEq("a config of 30 is cut to 6", RenownPlaylistSquadCap(30, false), RENOWN_STOCK_SQUAD);
    AssertEq("a smaller config stays", RenownPlaylistSquadCap(4, false), 4);
    AssertEq("the stock config of 6 stays 6", RenownPlaylistSquadCap(6, false), RENOWN_STOCK_SQUAD);
    AssertEq("Big Squad raises a config of 6 to 10", RenownPlaylistSquadCap(6, true), RENOWN_BIG_SQUAD);
    AssertEq("Big Squad cuts a config of 30 to 10", RenownPlaylistSquadCap(30, true), RENOWN_BIG_SQUAD);

    // A plain Expedition takes all its mercs; an objective is for one squad.
    int expeditions = FindRenownPlaylist("expeditions");
    int raid = FindRenownPlaylist("raid");
    AssertTrue("open: the Expeditions playlist", IsRenownOpenExpedition(expeditions, RenownObjective_None));
    AssertTrue("open: an Expedition without a playlist", IsRenownOpenExpedition(-1, RenownObjective_None));
    AssertFalse("open: not a Raid", IsRenownOpenExpedition(raid, RenownObjective_Raid));
    AssertFalse("open: not a Raid whose map has no objective", IsRenownOpenExpedition(raid, RenownObjective_None));
    AssertFalse("open: not an Expedition set to the Escort", IsRenownOpenExpedition(expeditions, RenownObjective_Escort));

    bool savedActive = g_PlaylistActive;
    int savedBits = g_RenownModifierBits;
    RenownPlaylistSnapshot savedPlaylist;
    savedPlaylist = g_Playlist;
    g_PlaylistActive = true;
    g_RenownModifierBits = 0;
    int stockTeam = LimitRenownPlaylistSquad(10);
    g_RenownModifierBits = 1 << view_as<int>(Modifier_BigSquad);
    int big = LimitRenownPlaylistSquad(10);
    int bigFromStock = LimitRenownPlaylistSquad(6);
    g_Playlist.playlist = raid;
    g_Playlist.objective = view_as<int>(RenownObjective_Raid);
    int raidBig = LimitRenownExpeditionSquad(32);
    g_RenownModifierBits = 0;
    int raidStock = LimitRenownExpeditionSquad(32);
    g_Playlist.playlist = expeditions;
    g_Playlist.objective = view_as<int>(RenownObjective_None);
    bool plain = GetRenownConfiguredObjective() == RenownObjective_None;
    int expedition = LimitRenownExpeditionSquad(32);
    g_Playlist = savedPlaylist;
    g_PlaylistActive = savedActive;
    g_RenownModifierBits = savedBits;
    AssertEq("live: no Big Squad caps RED at 6", stockTeam, RENOWN_STOCK_SQUAD);
    AssertEq("live: Big Squad keeps 10", big, 10);
    AssertEq("live: Big Squad lifts the stock config to 10", bigFromStock, RENOWN_BIG_SQUAD);
    AssertEq("live: a Raid takes 6", raidStock, RENOWN_STOCK_SQUAD);
    AssertEq("live: a Raid with Big Squad takes 10", raidBig, RENOWN_BIG_SQUAD);
    // renown_objective can hold this server to an objective.
    AssertEq("live: an Expedition takes 32", expedition, plain ? 32 : RENOWN_STOCK_SQUAD);
}

// Fixture: every modifier game-data knows, id to label. The plugin must know
// each one by the same id and show the same label.
public void RenownTest_ModifierParity()
{
    RequireRenownTestFixture("modifiers");
    AssertTrue("modifiers has entries", g_RenownTestFixtures.GotoFirstSubKey(false));
    int count = 0;
    do
    {
        char id[32];
        char label[64];
        g_RenownTestFixtures.GetSectionName(id, sizeof(id));
        g_RenownTestFixtures.GetString(NULL_STRING, label, sizeof(label));
        int modifier = FindRenownModifier(id);
        int bots = FindRenownBotsLevel(id);
        char text[96];
        if (bots > 0)
        {
            // A level of the Bot Multiplier (bot_multiplier.inc).
            char botsLabel[16];
            FormatRenownBotsLabel(bots, botsLabel, sizeof(botsLabel));
            FormatEx(text, sizeof(text), "label of %s", id);
            AssertStrEq(text, botsLabel, label);
            count++;
            continue;
        }
        FormatEx(text, sizeof(text), "the plugin knows modifier %s", id);
        AssertTrue(text, modifier != -1);
        if (modifier != -1)
        {
            FormatEx(text, sizeof(text), "label of %s", id);
            AssertStrEq(text, g_RenownModifierLabels[modifier], label);
        }
        count++;
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
    AssertTrue("at least 5 modifiers checked", count >= 5);
}

// Fixture: the modifiers game-data holds back because the plugin does not run
// them: none today, since the plugin runs the Bot Multiplier (#197). The site
// and the queue offer none of them, and the plugin must not claim to know one,
// so a held id can never pass as supported.
public void RenownTest_HeldModifiers()
{
    RequireRenownTestFixture("held_modifiers");
    if (!g_RenownTestFixtures.GotoFirstSubKey(false))
    {
        return;
    }
    do
    {
        char id[32];
        g_RenownTestFixtures.GetSectionName(id, sizeof(id));
        char text[96];
        FormatEx(text, sizeof(text), "the plugin does not run held modifier %s", id);
        AssertTrue(text, FindRenownModifier(id) == -1 && FindRenownBotsLevel(id) == 0);
    }
    while (g_RenownTestFixtures.GotoNextKey(false));
}

#include "renown/playlist_modifiers_tests.inc"
